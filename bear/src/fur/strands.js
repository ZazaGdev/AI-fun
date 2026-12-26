import { BufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cross, float, fract, length, max, mix, normalize, positionGeometry, sin, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { skinOf } from '../body/pose-uniforms.js';
import { ownSpeed, pixelAtOne, sunWorld } from '../picture/frame.js';
import { StrandMaterial } from './light.js';
import { wetAt } from '../place/wet.js';
import { STRIDE } from './roots.js';

export function ribbonGeometry(data, pieces, names, stride = STRIDE) {
  const geometry = new InstancedBufferGeometry();
  const points = new Float32Array((pieces + 1) * 2 * 3);
  const indices = [];
  for (let r = 0; r <= pieces; r++) {
    points.set([r / pieces, -0.5, 0, r / pieces, 0.5, 0], r * 6);
    if (r < pieces) {
      const a = r * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geometry.setAttribute('position', new BufferAttribute(points, 3));
  geometry.setIndex(indices);
  const buffer = new InstancedInterleavedBuffer(data, stride);
  names.forEach((name, i) => geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, i * 4)));
  geometry.instanceCount = data.length / stride;
  return geometry;
}

export function ribbonAt(centre, tangent, width) {
  const t = positionGeometry.x;
  const away = cameraPosition.sub(centre);
  const side = normalize(cross(tangent, away));
  const wide = max(width, away.length().mul(pixelAtOne).mul(0.75)).mul(float(1).sub(t.mul(t).mul(0.88)));
  return centre.add(side.mul(positionGeometry.y).mul(wide));
}

export const inView = (direction) => cameraViewMatrix.mul(vec4(direction, 0)).xyz;

const ROOT = vec3(0.022, 0.013, 0.0085);
const MIDDLE = vec3(0.072, 0.043, 0.024);
const TIP = vec3(0.235, 0.152, 0.08);
const GREY_MIDDLE = vec3(0.062, 0.047, 0.035);
const GREY_TIP = vec3(0.185, 0.148, 0.11);

const BEAD_EVERY = 420;

function createBeads(data, tipOf, pose) {
  const picked = new Float32Array(Math.floor(data.length / STRIDE / BEAD_EVERY) * STRIDE);
  for (let i = 0; i < picked.length / STRIDE; i++) picked.set(data.subarray(i * BEAD_EVERY * STRIDE, (i * BEAD_EVERY + 1) * STRIDE), i * STRIDE);
  const geometry = ribbonGeometry(picked, 1, ['fRoot', 'fNormal', 'fComb', 'fBend', 'fClump', 'fBones', 'fWeights', 'fLook']);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, -0.5, 0, 0, 0.5, 0, 1, -0.5, 0, 1, 0.5, 0]), 3));
  const bones = attribute('fBones', 'vec4');
  const weights = attribute('fWeights', 'vec4');
  const look = attribute('fLook', 'vec4');
  const skin = skinOf(pose.nowNode, bones, weights);
  const centre = tipOf({ skin, sway: pose.sway });
  const before = tipOf({ skin: skinOf(pose.beforeNode, bones, weights), sway: pose.swayBefore });
  const corner = vec2(positionGeometry.x.sub(0.5), positionGeometry.y);
  const forward = normalize(cameraPosition.sub(centre));
  const side = normalize(cross(vec3(0, 1, 0), forward));
  const up = cross(forward, side);
  const size = fract(look.z.mul(13.7)).mul(0.0042).add(0.0032).mul(smoothstep(0.1, 0.6, pose.wet));
  const position = centre.add(side.mul(corner.y.mul(size))).add(up.mul(corner.x.mul(size).mul(1.35)));
  const c = varying(corner);
  const r = length(c);
  const spark = smoothstep(0.17, 0.05, length(c.sub(vec2(0.13, -0.12))));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: 2 });
  material.positionNode = position;
  material.colorNode = mix(vec3(0.16, 0.15, 0.13), vec3(0.02, 0.018, 0.015), smoothstep(0.2, 0.46, r)).add(vec3(1.5, 1.35, 1.1).mul(spark));
  material.opacityNode = smoothstep(0.5, 0.4, r).mul(smoothstep(0.1, 0.45, r).mul(0.5).add(0.35).add(spark));
  material.alphaTest = 0.01;
  material.mrtNode = ownSpeed(position, position.add(before.sub(centre)));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { frustumCulled: false, renderOrder: 5, visible: false });
  return mesh;
}

export function createFur(data, pose, fine = 1) {
  const geometry = ribbonGeometry(data, 5, ['fRoot', 'fNormal', 'fComb', 'fBend', 'fClump', 'fBones', 'fWeights', 'fLook']);
  const root = attribute('fRoot', 'vec4');
  const normal = attribute('fNormal', 'vec4');
  const comb = attribute('fComb', 'vec4');
  const bend = attribute('fBend', 'vec4');
  const clump = attribute('fClump', 'vec4');
  const bones = attribute('fBones', 'vec4');
  const weights = attribute('fWeights', 'vec4');
  const look = attribute('fLook', 'vec4');
  const grown = uniform(1);

  const t = positionGeometry.x;
  const length = root.w.mul(grown);
  const guard = comb.w;
  const side = normalize(cross(normal.xyz, comb.xyz));
  const waves = float(1).sub(guard).mul(length).mul(0.085).add(length.mul(0.006));
  const wetted = wetAt(skinOf(pose.nowNode, bones, weights).mul(vec4(root.xyz, 1)).xyz);
  const soaked = wetted.max(pose.wet);
  const clumped = mix(clump.w, float(0.94), soaked);
  const local = root.xyz
    .add(comb.xyz.mul(t).add(bend.xyz.mul(t.mul(t))).mul(length))
    .add(side.mul(sin(t.mul(9).add(look.z)).mul(waves).mul(t)))
    .add(clump.xyz.mul(t.mul(t.sqrt())).mul(clumped));
  const slope = comb.xyz.add(bend.xyz.mul(t.mul(2))).mul(length)
    .add(clump.xyz.mul(t.sqrt().mul(1.5)).mul(clumped))
    .add(side.mul(sin(t.mul(9).add(look.z)).mul(waves)));

  const place = (skin, sway) => {
    const p = skin.mul(vec4(local, 1)).xyz
      .add(vec3(0, -0.13, 0).mul(length).mul(t.mul(t)))
      .add(sway.mul(t.mul(t)).mul(length).mul(20));
    return vec3(p.x, max(p.y, float(pose.ground).add(t.mul(0.004)).add(0.0008)), p.z);
  };
  const skin = skinOf(pose.nowNode, bones, weights);
  const centre = place(skin, pose.sway);
  const tangent = normalize(skin.mul(vec4(slope, 0)).xyz);
  const outward = normalize(skin.mul(vec4(normal.xyz, 0)).xyz);
  const width = mix(float(0.00022), float(0.00034), guard).add(normal.w.mul(0.00012)).mul(fine);
  const position = ribbonAt(centre, tangent, width);

  const patch = look.x;
  const shade = bend.w.mul(look.y);
  const pale = smoothstep(0.15, 1, patch.add(normal.w.mul(1.1).sub(0.55))).mul(guard.mul(0.86).add(0.14));
  const grey = look.w;
  const middle = mix(MIDDLE, GREY_MIDDLE, grey);
  // The leg alone, not the muzzle whose look.y is above 1. Warm enough that a blue sky cannot turn it grey.
  const leg = smoothstep(0.55, 1, look.y).mul(float(1).sub(smoothstep(1.02, 1.1, look.y)));
  const warm = mix(vec3(1), vec3(1.14, 0.9, 0.7), leg);
  const gold = mix(vec3(1), vec3(1.16, 0.97, 0.74), leg);
  const tip = mix(middle.mul(1.5), mix(TIP, GREY_TIP, grey), pale).mul(shade).mul(gold);
  const low = mix(ROOT, middle.mul(shade).mul(warm), smoothstep(0.08, 0.55, t));
  const color = mix(low, tip, smoothstep(0.45, 0.95, t)).mul(mix(float(0.72), float(1), guard)).mul(mix(float(1), float(0.45), wetted)).mul(mix(float(1), float(0.82), pose.wet));

  const bent = normalize(outward.add(tangent.mul(0.45)));
  const hair = {
    color: varying(color),
    tip: varying(tip.mul(mix(float(1), float(0.55), wetted)).mul(mix(float(1), float(0.9), pose.wet))),
    gloss: varying(mix(float(1), float(3.2), soaked)),
    along: varying(t),
    tangent: varying(inView(tangent)),
    normal: varying(inView(outward)),
    shift: varying(normal.w.sub(0.5).mul(0.22)),
    depth: varying(mix(float(1.25), float(0.75), guard)),
    open: varying(mix(float(1.05), float(1.75), smoothstep(-0.3, 0.9, outward.y))),
  };
  const material = new StrandMaterial(hair);
  material.positionNode = position;
  material.normalNode = normalize(varying(inView(bent)));
  material.colorNode = hair.color;
  material.mrtNode = ownSpeed(position, position.add(place(skinOf(pose.beforeNode, bones, weights), pose.swayBefore).sub(centre)));
  material.receivedShadowPositionNode = varying(position.add(sunWorld.mul(length.mul(0.75).add(0.004))));

  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  const most = geometry.instanceCount;
  const beads = createBeads(data, (names) => {
    const tip = comb.xyz.add(bend.xyz).mul(root.w).add(clump.xyz.mul(clump.w));
    return names.skin.mul(vec4(root.xyz.add(tip), 1)).xyz.add(vec3(0, -0.13, 0).mul(root.w)).add(names.sway.mul(root.w).mul(20));
  }, pose);

  return {
    mesh, beads, grown,
    thin(share) {
      geometry.instanceCount = Math.round(most * share);
    },
    count: () => geometry.instanceCount,
  };
}
