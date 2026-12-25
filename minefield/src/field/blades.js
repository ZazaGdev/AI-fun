import { Mesh, Sphere, StorageBufferAttribute, Vector3 } from 'three/webgpu';
import {
  add, attribute, cameraViewMatrix, cos, cross, float, int, max, mix, mul, normalize, positionGeometry, sin, smoothstep, step, storage, sub, varying, vec3, vec4,
} from 'three/tsl';
import { EMPTIED } from '../blast/crater.js';
import { homeOfSod, ringAt, singeAt } from '../blast/ring.js';
import { twinned } from '../blast/twin.js';
import { intoTheDistance } from './ground.js';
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

export function createBladeMaterial(options) {
  const { sky } = options;
  const made = (struck) => {
    const material = bladeMaterial(options, struck);
    if (sky) material.outputNode = intoTheDistance(sky);
    return material;
  };
  return twinned(made(false), made(true));
}

function bladeMaterial({ kind, poses, taken, least = 0.8, shading = 'blade' }, struck) {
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
  const grown = vec3(lean.x, 0, lean.y).add(flip.mul(flat.mul(0.9)));
  const home = kind === 'sod' ? homeOfSod(tint.w, root.xz) : root.xz;
  let burnt = float(0);
  let laid = grown;
  if (struck) {
    const singe = singeAt(home, clockNow);
    // Only a sod that says it is burnt, because one that flew to the heap before the blast keeps its square's place in this sum.
    const reached = kind === 'sod' ? step(0.01, poseNode(poses.now, tint.w).bend.zw.length()) : float(1);
    burnt = singe.z.mul(reached);
    laid = mix(grown, vec3(singe.x, 0, singe.y).mul(0.95), burnt);
  }

  const shape = (buffer, now) => {
    let leaning = laid;
    let rise = float(1).sub(flat.mul(0.93));
    if (struck) {
      const ring = ringAt(home, now);
      const front = vec3(ring.x, 0, ring.y);
      leaning = laid.add(front.mul(1.1));
      rise = rise.mul(float(1).sub(burnt.mul(0.88))).mul(float(1).sub(front.length().mul(0.75).min(0.8)));
    }
    const local = vec3(0, 1, 0).mul(rise).mul(t.sub(droop.mul(t).mul(t).mul(0.45)))
      .add(leaning.mul(t.mul(float(1).sub(droop.mul(0.3))).add(droop.mul(t).mul(t))))
      .mul(length);
    const slope = vec3(0, 1, 0).mul(rise).mul(float(1).sub(droop.mul(t).mul(0.9)))
      .add(leaning.mul(float(1).sub(droop.mul(0.3)).add(droop.mul(t).mul(2))));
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
    const stiffened = float(1).sub(stiff).mul(float(1).sub(flat));
    const give = struck ? stiffened.mul(float(1).sub(burnt)) : stiffened;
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
  const lively = tipped.mul(mix(float(0.7), float(1.14), smoothstep(0, 0.8, along)));
  let colour = lively;
  if (struck) {
    const scorched = varying(burnt);
    const brown = mix(vec3(0.028, 0.021, 0.014), vec3(0.068, 0.053, 0.03), dryness);
    const singed = mix(lively, brown, smoothstep(0, 0.6, scorched.add(dryness.sub(0.5).mul(0.3))));
    const black = smoothstep(0.35, 0.8, along.add(scorched.sub(1).mul(0.45)).add(dryness.sub(0.5).mul(0.3))).mul(scorched);
    const charred = mix(singed, vec3(0.012, 0.01, 0.008), black);
    const shining = varying(ringAt(home, clockNow).z);
    colour = mix(charred, charred.mul(1.7).add(vec3(0.2, 0.18, 0.11)), shining.min(1));
  }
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
