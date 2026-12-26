import { Quaternion, Vector3 } from 'three';
import { createRandom } from '../sim/random.js';
import { fallPath, solidsForPieces } from './fall.js';
import { BREAKS } from './parts.js';
import { poseOf } from './pose.js';

const LONG = [0, 1, 0];
// For each type: how far above the floor its middle lies, and which of its axes lies down.
const LIES = {
  head: [0.1, null], neck: [0.042, null], chest: [0.11, LONG], belly: [0.068, null], hips: [0.09, null], ball: [0, null],
  upper: [0.045, LONG], fore: [0.036, LONG], hand: [0.027, LONG], thigh: [0.065, LONG], shin: [0.048, LONG], foot: [0.035, null],
};

export function piecesOf(fall, level, shards) {
  const random = createRandom(9001 + fall.n * 131 + fall.bot);
  const boxes = solidsForPieces(level);
  const { parts } = poseOf(fall);
  const hit = new Vector3(...fall.at);
  const dir = new Vector3(...fall.dir);
  const where = new Vector3();
  let broken = null;
  parts.forEach((part) => {
    if (!BREAKS[part.type]) return;
    const far = where.setFromMatrixPosition(part.matrix).distanceTo(hit);
    if (!broken || far < broken.far) broken = { part, far };
  });

  const middle = new Vector3(fall.x, 1.1, fall.z);
  const body = (position, quaternion, scale, share, radius, flat, spinning) => {
    const out = position.clone().sub(middle).setY(0).multiplyScalar(0.8 + random() * 1.6);
    const fromHit = position.clone().sub(hit);
    const near = 1 / (1 + fromHit.lengthSq() * 12);
    const velocity = dir.clone().multiplyScalar(fall.speed * share * (0.55 + random() * 0.65 + near * 0.5))
      .add(out)
      .addScaledVector(fromHit.normalize(), near * 2.2 * random())
      .add(new Vector3((random() - 0.5) * 1.1, 0.5 + random() * 1.5 + near, (random() - 0.5) * 1.1));
    const spin = new Vector3(random() - 0.5, random() - 0.5, random() - 0.5);
    return { scale, path: fallPath({ position, quaternion, velocity, spin, rate: spinning * (0.5 + random()), radius, flat }, boxes) };
  };
  const apart = (part) => {
    const position = new Vector3();
    const quaternion = new Quaternion();
    const scale = new Vector3();
    part.matrix.decompose(position, quaternion, scale);
    return { position, quaternion, scale };
  };

  const whole = parts.map((part) => {
    if (part === broken.part) return null;
    const { position, quaternion, scale } = apart(part);
    const [lies, flat] = LIES[part.type];
    return body(position, quaternion, scale, 0.16, lies || scale.x, flat, 7);
  });
  const { position, quaternion } = apart(broken.part);
  const bits = shards[broken.part.type].map((shard) => {
    const at = shard.centre.clone().applyQuaternion(quaternion).add(position);
    return body(at, quaternion, new Vector3(1, 1, 1), 0.24, shard.radius, null, 14);
  });
  return { broken: broken.part.type, whole, bits };
}
