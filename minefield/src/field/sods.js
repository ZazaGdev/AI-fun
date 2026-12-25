import { BoxGeometry, BufferAttribute, DoubleSide, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraViewMatrix, float, luminance, mix, mx_noise_float, normalize, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CRUMB, MAT, MUD, WALL } from '../materials/library.js';
import { marked } from '../picture/frame.js';
import { SOD, SQUARES, THICK } from './layout.js';
import { fbm, smooth, wave } from './noise.js';
import { rimDistance, topAt, warp } from './sod-shape.js';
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
      const out = Math.hypot(x, z) || 1;
      const nx = Math.abs(x) > Math.abs(z) ? Math.sign(x) : (x / out) * 0.4;
      const nz = Math.abs(z) >= Math.abs(x) ? Math.sign(z) : (z / out) * 0.4;
      // No finer than the mesh can carry (about 30 waves a metre), or the walls crease into upright planks.
      const crumble = wave((x + z) * 14 + square * 9, y * 34, 61) * 0.011 + wave((x - z) * 29, y * 75 + square, 62) * 0.008;
      const under = smooth(0.4, 1, depth) * (0.014 + 0.014 * wave((x + z) * 12 - square, 4.2, 63));
      const push = (crumble * smooth(0.05, 0.3, depth) - under) * side;
      wx += nx * push;
      wz += nz * push;
    }
    if (atTop) y = topAt(square, x, z);
    else if (depth > 0.99) y += fbm(x * 7 + square, z * 7, 64) * 0.022 + wave(x * 26 + square * 3, z * 26, 66) * 0.006;
    else y += wave(x * 51 + square, z * 51 - square, 65) * 0.006;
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

  const square = attribute('aSquare', 'float');
  const local = attribute('position', 'vec3');
  const facing = attribute('normal', 'vec3');
  const place = (buffer) => {
    const pose = poseNode(buffer, square);
    return pose.at.xyz.add(turned(bent(local, pose.bend), pose.turn));
  };
  const position = place(poses.now);
  const { turn, bend } = poseNode(poses.now, square);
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
  const wall = library.layer(WALL, vec2(across.add(offset.x), p.y.add(offset.y)), 0.34);

  const depth = float(THICK / 2).sub(p.y).div(THICK).clamp(0, 1);
  const earth = mix(wall.color, vec3(0.98, 0.99, 0.86).mul(luminance(wall.color)), 0.85);
  const mottled = mx_noise_float(vec3(p.x.mul(38), p.y.mul(70).add(which), p.z.mul(38))).mul(0.75).add(1);
  const sideColor = mix(earth.mul(vec3(0.24, 0.21, 0.16)), earth.mul(vec3(0.4, 0.34, 0.26)), smoothstep(0.14, 0.45, depth)).mul(mottled.max(0.35));

  const grey = luminance(mat.color);
  const thatch = mix(vec3(0.66, 0.9, 0.34), vec3(1.3, 1.12, 0.58), turf.x).mul(grey.mul(0.8).add(0.008)).mul(turf.z);
  const soilTop = earth.mul(vec3(0.34, 0.28, 0.21));
  const nearRim = smoothstep(0.255, 0.272, p.x.abs().max(p.z.abs()));
  const topColor = mix(thatch, soilTop, turf.y.max(nearRim.mul(0.4)));

  // The underside is damp loam, and its picture is laid from below: the wall's picture there reads as a weave.
  const loam = library.layer(CRUMB, p.xz.add(offset.mul(3.1)), 0.46);
  const clay = library.layer(MUD, vec2(p.z.add(offset.y), p.x.sub(offset.x)), 0.71);
  const damp = mix(loam.color, clay.color, smoothstep(0.3, 0.7, mx_noise_float(vec3(p.x.mul(9), which, p.z.mul(9))).add(0.5)));
  const underColor = mix(damp, vec3(1.02, 0.98, 0.82).mul(luminance(damp)), 0.55).mul(0.4);
  const color = mix(mix(sideColor, underColor, under), topColor, top);

  const bumps = mix(mix(wall.slope, mat.slope, top), loam.slope.mul(1.3), under);
  const flatten = top.max(under);
  const tangentU = mix(alongX.select(vec3(0, 0, 1), vec3(1, 0, 0)), vec3(1, 0, 0), flatten);
  const tangentV = mix(vec3(0, 1, 0), vec3(0, 0, -1), flatten);
  const bumped = normalize(n.add(tangentU.mul(bumps.x.mul(1.2))).add(tangentV.mul(bumps.y.mul(1.2))));
  const world = normalize(turned(bumped, q));

  const lit = which.sub(hovered).abs().lessThan(0.5).select(float(1), float(0));
  const occlusion = mix(mix(float(0.3), float(1), smoothstep(0.95, 0.0, depth)), float(0.62), top);

  const material = new MeshStandardNodeMaterial();
  material.side = DoubleSide;
  material.positionNode = position;
  material.normalNode = cameraViewMatrix.mul(vec4(world, 0)).xyz;
  material.colorNode = color.mul(mix(float(1), float(0.72), lit.mul(top.oneMinus())));
  material.roughnessNode = float(0.96);
  material.metalnessNode = float(0);
  material.aoNode = occlusion.mul(mix(mix(wall.ao, mat.ao, top), loam.ao, under));
  material.mrtNode = marked(position, place(poses.before), cameraViewMatrix.mul(vec4(world, 0)).xyz, float(1));

  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return { mesh };
}
