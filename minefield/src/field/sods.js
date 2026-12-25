import { BoxGeometry, BufferAttribute, DoubleSide, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraViewMatrix, float, luminance, mix,normalize, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT, WALL } from '../materials/library.js';
import { marked } from '../picture/frame.js';
import { SOD, SQUARES, THICK } from './layout.js';
import { clamp, fbm, smooth, wave } from './noise.js';
import { CORNER, HALF_SOD, edgeAt, rimDistance, topAt } from './sod-shape.js';
import { poseNode, turned } from './sod-pose.js';

export const hovered = uniform(-1);

function sodGeometry(square) {
  const box = new BoxGeometry(SOD, THICK, SOD, 26, 5, 26);
  box.deleteAttribute('uv');
  box.deleteAttribute('normal');
  const geometry = mergeVertices(box, 1e-5);
  const at = geometry.getAttribute('position');
  const inner = HALF_SOD - CORNER;
  for (let i = 0; i < at.count; i++) {
    let x = at.getX(i);
    let y = at.getY(i);
    let z = at.getZ(i);
    const atTop = y > THICK / 2 - 1e-4;
    const dx = x - clamp(x, -inner, inner);
    const dz = z - clamp(z, -inner, inner);
    const length = Math.hypot(dx, dz);
    if (length > 1e-6) {
      const share = Math.max(Math.abs(dx), Math.abs(dz)) / length;
      x += dx * (share - 1);
      z += dz * (share - 1);
    }
    const rim = rimDistance(x, z);
    const depth = (THICK / 2 - y) / THICK;
    const side = 1 - smooth(0.0, 0.03, rim);
    if (side > 0) {
      const out = Math.hypot(x, z) || 1;
      const nx = Math.abs(x) > Math.abs(z) ? Math.sign(x) : (x / out) * 0.4;
      const nz = Math.abs(z) >= Math.abs(x) ? Math.sign(z) : (z / out) * 0.4;
      const crumble = wave((x + z) * 37 + square * 9, y * 70, 61) * 0.007 + wave((x - z) * 90, y * 160 + square, 62) * 0.0035;
      const under = smooth(0.45, 1, depth) * (0.012 + 0.01 * wave((x + z) * 19 - square, 4.2, 63));
      const push = (edgeAt(square, x, z) + crumble * smooth(0.05, 0.4, depth) - under) * side;
      x += nx * push;
      z += nz * push;
    }
    if (atTop) y = topAt(square, x, z);
    else if (depth > 0.99) y += fbm(x * 11 + square, z * 11, 64) * 0.022 + wave(x * 29 + square * 3, z * 31, 66) * 0.007;
    else y += wave(x * 51 + square, z * 51 - square, 65) * 0.006 - (depth < 0.25 ? side * 0.008 : 0);
    at.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  geometry.setAttribute('aSquare', new BufferAttribute(new Float32Array(at.count).fill(square), 1));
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
    return pose.at.xyz.add(turned(local, pose.turn));
  };
  const position = place(poses.now);
  const turn = poseNode(poses.now, square).turn;

  const p = varying(local);
  const n = varying(facing);
  const q = varying(turn);
  const which = varying(square);
  const offset = vec2(which.mul(0.317).fract(), which.mul(0.731).fract());

  const top = smoothstep(0.5, 0.85, n.y);
  const under = smoothstep(0.5, 0.85, n.y.negate());
  const mat = library.layer(MAT, p.xz.add(offset.mul(2.2)), 0.8);
  const alongX = n.x.abs().greaterThan(n.z.abs());
  const across = alongX.select(p.z, p.x);
  const wall = library.layer(WALL, vec2(across.add(offset.x), p.y.add(offset.y)), 0.34);

  const depth = float(THICK / 2).sub(p.y).div(THICK).clamp(0, 1);
  const matColor = mix(mat.color, vec3(0.95, 1.12, 0.45).mul(luminance(mat.color)), 0.75).mul(1.25).add(vec3(0.018, 0.024, 0.005));
  const earth = mix(wall.color, vec3(1.08, 0.94, 0.76).mul(luminance(wall.color)), 0.7);
  const humus = earth.mul(vec3(0.22, 0.2, 0.17));
  const loam = earth.mul(vec3(0.4, 0.36, 0.31));
  const sideColor = mix(mix(humus, matColor.mul(0.7), smoothstep(0.14, 0.0, depth)), loam, smoothstep(0.2, 0.55, depth));
  // Broken up by a second, smaller laying of the same picture, because one alone repeats as a quilt over the undersides.
  const fine = library.layer(WALL, vec2(p.z.add(offset.y), p.x.sub(offset.x)), 0.13);
  const color = mix(mix(sideColor, loam.mul(fine.color.g.mul(9).add(0.35)), under), matColor, top);

  const slope = mix(wall.slope, mat.slope, top);
  const tangentU = mix(alongX.select(vec3(0, 0, 1), vec3(1, 0, 0)), vec3(1, 0, 0), top);
  const tangentV = mix(vec3(0, 1, 0), vec3(0, 0, -1), top);
  const bumped = normalize(n.add(tangentU.mul(slope.x.mul(1.1))).add(tangentV.mul(slope.y.mul(1.1))));
  const world = normalize(turned(bumped, q));

  const lit = which.sub(hovered).abs().lessThan(0.5).select(float(1), float(0));
  const occlusion = mix(mix(float(0.22), float(1), smoothstep(0.95, 0.0, depth)), float(0.62), top);

  const material = new MeshStandardNodeMaterial();
  material.side = DoubleSide;
  material.positionNode = position;
  material.normalNode = cameraViewMatrix.mul(vec4(world, 0)).xyz;
  material.colorNode = color.mul(mix(float(1), float(0.72), lit.mul(top.oneMinus())));
  material.roughnessNode = float(0.96);
  material.metalnessNode = float(0);
  material.aoNode = occlusion.mul(mix(wall.ao, mat.ao, top));
  material.mrtNode = marked(position, place(poses.before), cameraViewMatrix.mul(vec4(world, 0)).xyz, float(1));

  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return { mesh };
}
