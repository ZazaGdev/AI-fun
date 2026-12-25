import { Mesh, Sphere, StorageBufferAttribute, Vector3 } from 'three/webgpu';
import {
  add, attribute, cameraViewMatrix, cos, cross, float, int, max, mix, mul, normalize, positionGeometry, sin, smoothstep, step, storage, sub, varying, vec3, vec4,
} from 'three/tsl';
import { EMPTIED } from '../blast/crater.js';
import { clockBefore, clockNow, eye, marked, pixelAtOne, sunWorld } from '../picture/frame.js';
import { EVER, craterHere } from './soil.js';
import { LeafMaterial } from './leaf-light.js';
import { bent, poseNode, turned } from './sod-pose.js';
import { stripGeometry } from './strip.js';
import { windShape } from './wind.js';

export const windNode = (x, z, now) => windShape({ add, sub, mul, sin }, x, z, now);

export function createTaken(count) {
  const flags = new StorageBufferAttribute(new Float32Array(count), 1);
  return { attribute: flags, node: storage(flags, 'float', count).toReadOnly() };
}

export function createBladeMaterial({ kind, poses, taken, least = 0.8, shading = 'blade' }) {
  const root = attribute('aRoot', 'vec4');
  const lean = attribute('aLean', 'vec4');
  const tint = attribute('aTint', 'vec4');
  const more = attribute('aMore', 'vec4');
  const t = positionGeometry.x;
  const v = positionGeometry.y;

  const length = root.w;
  const droop = lean.z;
  const stiff = more.z;
  const phase = more.y;
  const flat = kind === 'meadow' ? taken.node.element(int(more.w.max(0))).min(1).mul(step(0, more.w)) : float(0);
  const flip = vec3(cos(more.x), 0, sin(more.x));
  const leaning = vec3(lean.x, 0, lean.y).add(flip.mul(flat.mul(0.9)));

  const rise = float(1).sub(flat.mul(0.93));
  const local = vec3(0, 1, 0).mul(rise).mul(t.sub(droop.mul(t).mul(t).mul(0.45)))
    .add(leaning.mul(t.mul(float(1).sub(droop.mul(0.3))).add(droop.mul(t).mul(t))))
    .mul(length);
  const slope = vec3(0, 1, 0).mul(rise).mul(float(1).sub(droop.mul(t).mul(0.9)))
    .add(leaning.mul(float(1).sub(droop.mul(0.3)).add(droop.mul(t).mul(2))));

  const shape = (buffer, now) => {
    let at = root.xyz.add(local);
    let base = root.xyz;
    let tangent = slope;
    let shown = float(1);
    let side = normalize(cross(slope, flip));
    if (kind === 'sod') {
      const pose = poseNode(buffer, tint.w);
      base = pose.at.xyz.add(turned(bent(root.xyz, pose.bend), pose.turn));
      at = base.add(turned(local, pose.turn));
      tangent = turned(tangent, pose.turn);
      side = turned(side, pose.turn);
    }
    if (kind === 'soil') {
      const dug = craterHere(root.xz, clockNow, float(EVER)).x;
      shown = step(0.3, poseNode(buffer, float(-2).sub(tint.w)).at.w).mul(step(EMPTIED, dug));
      at = at.add(vec3(0, dug, 0));
    }
    const wind = windNode(base.x, base.z, now);
    const give = float(1).sub(stiff).mul(float(1).sub(flat));
    const flutter = sin(now.mul(mix(float(7), float(11), phase)).add(phase.mul(31))).mul(0.07).mul(wind.gust.add(0.25));
    const bend = vec3(wind.x.sub(wind.z.mul(flutter)), 0, wind.z.add(wind.x.mul(flutter))).mul(give);
    const push = bend.sub(vec3(0, bend.dot(bend).mul(0.7), 0));
    return {
      centre: at.add(push.mul(t.mul(t)).mul(length)),
      tangent: normalize(tangent.add(push.mul(t.mul(2)))),
      side,
      shown,
    };
  };

  const taper = float(1).sub(t.mul(t).mul(t).mul(0.9)).mul(smoothstep(0, 0.22, t).mul(0.35).add(0.65));
  const place = (form) => {
    const reach = form.centre.sub(eye).length();
    const floor = reach.mul(pixelAtOne).mul(least).mul(float(1).sub(t.mul(0.55)));
    return form.centre.add(form.side.mul(v).mul(max(lean.w.mul(taper), floor))).mul(form.shown);
  };

  const now = shape(poses.now, clockNow);
  const before = shape(poses.before, clockBefore);
  const position = place(now);
  const position0 = place(before);

  const nrm = normalize(cross(now.side, now.tangent));
  const rounded = normalize(nrm.add(now.side.mul(v).mul(1.1)));

  const along = varying(t);
  const seed = varying(phase);
  const base = varying(tint.xyz);
  const dryness = seed.mul(13.7).fract();
  const green = shading === 'blade';
  const tipped = green ? mix(base, vec3(0.3, 0.215, 0.085), smoothstep(0.62, 1, along).mul(smoothstep(0.55, 1, dryness))) : base;
  const colour = tipped.mul(mix(float(0.7), float(1.14), smoothstep(0, 0.8, along)));
  const shade = green ? mix(float(0.22), float(1), smoothstep(0, 0.66, along)) : mix(float(0.55), float(1), along);

  const normalView = cameraViewMatrix.mul(vec4(varying(rounded), 0)).xyz;
  const material = new LeafMaterial({ color: colour, shade, normal: normalView });
  material.positionNode = position;
  material.normalNode = normalize(normalView);
  material.mrtNode = marked(position, position0, normalView, float(green ? 0.35 : 1));
  material.receivedShadowPositionNode = varying(position.add(sunWorld.mul(length.mul(0.1).add(0.004))));
  return material;
}

export function createStrips(data, pieces, material, { casts = true, centre, radius } = {}) {
  const sphere = centre ? new Sphere(new Vector3(...centre), radius) : undefined;
  const mesh = new Mesh(stripGeometry(data, pieces, sphere), material);
  Object.assign(mesh, { castShadow: casts, receiveShadow: true, frustumCulled: Boolean(centre) });
  return mesh;
}
