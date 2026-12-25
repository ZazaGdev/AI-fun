import { BufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cross, float, max, mix, normalize, positionGeometry, sin, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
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

export function createFur(data, pose) {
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
  const soaked = wetAt(skinOf(pose.nowNode, bones, weights).mul(vec4(root.xyz, 1)).xyz);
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
  const width = mix(float(0.00022), float(0.00034), guard).add(normal.w.mul(0.00012));
  const position = ribbonAt(centre, tangent, width);

  const patch = look.x;
  const shade = bend.w.mul(look.y);
  const pale = smoothstep(0.15, 1, patch.add(normal.w.mul(1.1).sub(0.55))).mul(guard.mul(0.86).add(0.14));
  const grey = look.w;
  const middle = mix(MIDDLE, GREY_MIDDLE, grey);
  const tip = mix(middle.mul(1.5), mix(TIP, GREY_TIP, grey), pale).mul(shade);
  const low = mix(ROOT, middle.mul(shade), smoothstep(0.08, 0.55, t));
  const color = mix(low, tip, smoothstep(0.45, 0.95, t)).mul(mix(float(0.72), float(1), guard)).mul(mix(float(1), float(0.45), soaked));

  const bent = normalize(outward.add(tangent.mul(0.45)));
  const hair = {
    color: varying(color),
    tip: varying(tip.mul(mix(float(1), float(0.55), soaked))),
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
  return {
    mesh, grown,
    thin(share) {
      geometry.instanceCount = Math.round(most * share);
    },
    count: () => geometry.instanceCount,
  };
}
