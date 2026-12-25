import { BoxGeometry, BufferAttribute, DoubleSide, Mesh, MeshPhysicalNodeMaterial } from 'three/webgpu';
import { Fn, If, attribute, cameraViewMatrix, dot, float, luminance, mix, mx_noise_float, normalize, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { twinned } from '../blast/twin.js';
import { CRUMB, MAT, MUD } from '../materials/library.js';
import { marked } from '../picture/frame.js';
import { SOD, SQUARES, THICK } from './layout.js';
import { smooth, wave } from './noise.js';
import { cutEarth, rootFelt } from './sod-earth.js';
import { outwards, rimDistance, topAt, underDrop, wallPush, warp } from './sod-shape.js';
import { bent, poseNode, turned } from './sod-pose.js';
import { turfOfSquare } from './turf.js';

export const hovered = uniform(-1);

const PIECES = 34;

function sodGeometry(square) {
  const box = new BoxGeometry(SOD, THICK, SOD, PIECES, 7, PIECES);
  box.deleteAttribute('uv');
  box.deleteAttribute('normal');
  // An attribute that differs between top and sides keeps mergeVertices from joining them, so that the cut edge stays sharp.
  const face = new Float32Array(box.getAttribute('position').count);
  const upper = box.groups[2];
  for (let i = upper.start; i < upper.start + upper.count; i++) face[box.index.getX(i)] = 1;
  box.setAttribute('aFace', new BufferAttribute(face, 1));
  const geometry = mergeVertices(box, 1e-5);
  const at = geometry.getAttribute('position');
  const turf = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    let y = at.getY(i);
    const z = at.getZ(i);
    const atTop = y > THICK / 2 - 1e-4;
    const rim = rimDistance(square, x, z);
    const depth = (THICK / 2 - y) / THICK;
    const side = 1 - smooth(0.0, 0.025, rim);
    let [wx, wz] = warp(square, x, z);
    if (side > 0) {
      const [nx, nz] = outwards(x, z);
      const push = wallPush(square, x, z, y) * side;
      wx += nx * push;
      wz += nz * push;
    }
    if (atTop) y = topAt(square, x, z);
    else if (depth > 0.99) y += underDrop(square, x, z);
    else y += wave(x * 51 + square, z * 51 - square, 65) * 0.003;
    at.setXYZ(i, wx, y, wz);
    const here = turfOfSquare(square, x, z);
    turf.set([here.dry, here.bare, here.light * here.sod], i * 3);
  }
  geometry.deleteAttribute('aFace');
  geometry.computeVertexNormals();
  geometry.setAttribute('aSquare', new BufferAttribute(new Float32Array(at.count).fill(square), 1));
  geometry.setAttribute('aTurf', new BufferAttribute(turf, 3));
  return geometry;
}

export function createSods(library, poses) {
  const geometry = mergeGeometries(Array.from({ length: SQUARES }, (_, square) => sodGeometry(square)));
  geometry.computeBoundingSphere();
  const material = twinned(sodMaterial(library, poses, false), sodMaterial(library, poses, true));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return { mesh };
}

function sodMaterial(library, poses, struck) {
  const square = attribute('aSquare', 'float');
  const local = attribute('position', 'vec3');
  const facing = attribute('normal', 'vec3');
  const { turn, bend } = poseNode(poses.now, square);
  // The side towards a crater breaks off ragged, because a clean cut there looks as if nothing had happened.
  const bitten = !struck ? local : Fn(() => {
    const whole = vec3(local).toVar();
    const much = bend.zw.length();
    If(much.greaterThan(0.01), () => {
      const way = bend.zw.div(much);
      const out = dot(local.xz, way);
      const along = local.x.mul(way.y).sub(local.z.mul(way.x));
      const torn = along.mul(47).add(along.mul(19).sin().mul(2.3)).sin().mul(along.mul(111).add(local.y.mul(83)).sin()).mul(0.5).add(0.5);
      const bite = smoothstep(0.12, 0.27, out).mul(much.mul(1.7).min(1)).mul(torn.mul(torn).mul(0.085).add(0.006));
      const upper = smoothstep(-0.02, 0.05, local.y);
      whole.assign(vec3(local.x.sub(way.x.mul(bite)), local.y.sub(bite.mul(upper).mul(0.8)), local.z.sub(way.y.mul(bite))));
    });
    return whole;
  })();
  const place = (buffer) => {
    const pose = poseNode(buffer, square);
    return pose.at.xyz.add(turned(bent(bitten, pose.bend), pose.turn));
  };
  const position = place(poses.now);
  const slope = local.xz.mul(bend.xy).mul(2 / (SOD / 2) ** 2);

  const p = varying(local);
  const n = varying(normalize(facing.add(vec3(slope.x, 0, slope.y).mul(facing.y))));
  const q = varying(turn);
  const which = varying(square);
  const turf = varying(attribute('aTurf', 'vec3'));
  const offset = vec2(which.mul(0.317).fract(), which.mul(0.731).fract());

  const top = smoothstep(0.5, 0.85, n.y);
  const under = smoothstep(0.5, 0.85, n.y.negate());
  const mat = library.layer(MAT, p.xz.add(offset.mul(2.2)), 0.8);
  const alongX = n.x.abs().greaterThan(n.z.abs());
  const across = alongX.select(p.z, p.x);
  const clods = library.layer(CRUMB, vec2(across.add(offset.x), p.y.add(offset.y)), 0.29);

  const depth = float(THICK / 2).sub(p.y).div(THICK).clamp(0, 1);
  const { color: cut, earthy, torn } = cutEarth(library, p, across, which, offset, depth);
  const felt = rootFelt(across, p.y, which, depth).mul(top.oneMinus()).mul(under.oneMinus());
  const sideColor = mix(cut, vec3(0.052, 0.038, 0.022).mul(torn.tone), felt.mul(0.55));

  const grey = luminance(mat.color);
  const thatch = mix(vec3(0.66, 0.9, 0.34), vec3(1.3, 1.12, 0.58), turf.x).mul(grey.mul(0.8).add(0.008)).mul(turf.z);
  const soilTop = earthy.mul(vec3(0.3, 0.27, 0.22)).mul(torn.tone);
  // Dark thatch at the very edge, because what shows there between the blades reads as a painted rim if it is pale.
  const nearRim = smoothstep(0.232, 0.262, p.x.abs().max(p.z.abs()));
  const topColor = mix(mix(thatch, soilTop, turf.y), mix(soilTop.mul(0.55), thatch.mul(0.35), grey.mul(3).clamp(0, 1)), nearRim);

  // The underside is damp loam, and its picture is laid from below: the wall's picture there reads as a weave.
  const loam = library.layer(CRUMB, p.xz.add(offset.mul(3.1)), 0.46);
  const clay = library.layer(MUD, vec2(p.z.add(offset.y), p.x.sub(offset.x)), 0.71);
  const damp = mix(loam.color, clay.color, smoothstep(0.3, 0.7, mx_noise_float(vec3(p.x.mul(9), which, p.z.mul(9))).add(0.5)));
  const underColor = mix(damp, vec3(1.04, 0.98, 0.88).mul(luminance(damp)), 0.7).mul(0.3).mul(torn.tone);
  const whole = mix(mix(sideColor, underColor, under), topColor, top);
  let color = whole;
  if (struck) {
    const burn = varying(bend.zw);
    const hurt = burn.length().mul(1.6).min(1);
    const towards = dot(p.xz, burn.div(burn.length().max(0.001))).add(mx_noise_float(vec3(p.x.mul(31), which, p.z.mul(31))).mul(0.07));
    const singed = smoothstep(-0.05, 0.2, towards).mul(hurt).clamp(0, 1);
    const charred = smoothstep(0.14, 0.25, towards).mul(hurt).clamp(0, 1);
    const scorched = mix(whole, whole.mul(vec3(0.48, 0.36, 0.3)).add(vec3(0.006, 0.0045, 0.003)), singed);
    color = mix(scorched, vec3(0.01, 0.009, 0.0085).mul(mx_noise_float(p.mul(130)).add(1)), charred.mul(0.92));
  }

  const bumps = mix(mix(clods.slope.mul(0.8), mat.slope, top), loam.slope.mul(1.3), under);
  const flatten = top.max(under);
  const tangentU = mix(alongX.select(vec3(0, 0, 1), vec3(1, 0, 0)), vec3(1, 0, 0), flatten);
  const tangentV = mix(vec3(0, 1, 0), vec3(0, 0, -1), flatten);
  const bumped = normalize(n.add(tangentU.mul(bumps.x.mul(1.2))).add(tangentV.mul(bumps.y.mul(1.2))));
  const flatways = torn.slope.sub(n.mul(dot(torn.slope, n))).mul(top.oneMinus().mul(0.9).add(0.1));
  const viewNormal = cameraViewMatrix.mul(vec4(normalize(turned(normalize(bumped.sub(flatways)), q)), 0)).xyz;

  const lit = which.sub(hovered).abs().lessThan(0.5).select(float(1), float(0));
  const occlusion = mix(mix(float(0.3), float(1), smoothstep(0.95, 0.0, depth)), float(0.62), top);

  // Physical for the weak glint alone: seen edge-on, the standard mirror share paints a pale lip along every cut.
  const material = new MeshPhysicalNodeMaterial();
  material.specularIntensityNode = float(0.25);
  material.side = DoubleSide;
  material.positionNode = position;
  material.normalNode = viewNormal;
  material.colorNode = color.mul(mix(float(1), float(0.72), lit.mul(top.oneMinus())));
  material.roughnessNode = float(0.96);
  material.metalnessNode = float(0);
  material.aoNode = occlusion.mul(mix(mix(clods.ao, mat.ao, top), loam.ao, under));
  material.mrtNode = marked(position, place(poses.before), viewNormal, float(1));
  return material;
}
