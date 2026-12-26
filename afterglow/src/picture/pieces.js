import { Quaternion, Vector3 } from 'three';
import { createRandom } from '../sim/random.js';
import { createFlight, groundOf, solidsForPieces } from './fall.js';
import { LARGE } from './parts.js';
import { poseOf } from './pose.js';

// Further than any piece gets, so that the other boxes need not be asked in every step of every piece.
const REACHED = 8;
const HEAVY = 1.5e-4;

const JOINTS = [
  ['head', 'neck'], ['neck', 'chest'], ['chest', 'belly'], ['belly', 'hips'],
  ...[0, 1].flatMap((s) => [
    ['chest', `shoulder${s}`], [`shoulder${s}`, `upper${s}`], [`upper${s}`, `elbow${s}`], [`elbow${s}`, `fore${s}`], [`fore${s}`, `hand${s}`],
    ['hips', `hipball${s}`], [`hipball${s}`, `thigh${s}`], [`thigh${s}`, `knee${s}`], [`knee${s}`, `shin${s}`], [`shin${s}`, `ankle${s}`], [`ankle${s}`, `foot${s}`],
  ]),
];

export function neighboursOf(name, steps = 3) {
  let found = new Set([name]);
  for (let i = 0; i < steps; i++) {
    const next = new Set(found);
    for (const [a, b] of JOINTS) {
      if (found.has(a)) next.add(b);
      if (found.has(b)) next.add(a);
    }
    found = next;
  }
  return found;
}

// The big round parts never fly whole: time all but stands after a hit, and they would hang there as smooth eggs.
export const breaksAtOnce = (hit) => new Set([...neighboursOf(hit), 'head', 'chest', 'hips']);

function nearby(level, x, z, open) {
  return solidsForPieces(level, open).filter(({ min, max }) => Math.hypot(x - Math.max(min[0], Math.min(max[0], x)), z - Math.max(min[2], Math.min(max[2], z))) < REACHED);
}

export function piecesOf(fall, level, shards) {
  const boxes = nearby(level, fall.x, fall.z, fall.open);
  const ground = groundOf(level);
  const { parts } = poseOf(fall);
  const hit = new Vector3(...fall.at);
  const dir = new Vector3(...fall.dir);
  const middle = new Vector3(fall.x, 1.1, fall.z);
  const posed = parts.map((part) => {
    const position = new Vector3();
    const quaternion = new Quaternion();
    const scale = new Vector3();
    part.matrix.decompose(position, quaternion, scale);
    return { ...part, position, quaternion, scale };
  });
  const struckPart = posed.filter((part) => LARGE.has(part.type)).reduce((best, part) => (part.position.distanceTo(hit) < best.position.distanceTo(hit) ? part : best));
  const atOnce = breaksAtOnce(struckPart.name);

  const thrown = (random, position, share) => {
    const fromHit = position.clone().sub(hit);
    const near = 1 / (1 + fromHit.lengthSq() * 12);
    const out = position.clone().sub(middle).setY(0).multiplyScalar(0.5 + random() * 1.4);
    return dir.clone().multiplyScalar(fall.speed * share * (0.5 + random() * 0.8 + near * 0.6))
      .add(out)
      .addScaledVector(fromHit.normalize(), near * 2.4 * random())
      .add(new Vector3((random() - 0.5) * 1.2, 0.2 + random() * 1.3 + near, (random() - 0.5) * 1.2));
  };
  const body = (random, from, scale, position, quaternion, velocity, spinning, more) => {
    const spin = new Vector3(random() - 0.5, random() - 0.5, random() - 0.5);
    return { scale, from, path: createFlight({ position, quaternion, velocity, spin, rate: spinning * (0.5 + random()), ...more }, boxes, ground) };
  };
  const shardsOf = (random, part, from, position, quaternion, velocityFor) => shards[part.type].map((shard) => {
    const off = shard.centre.clone().multiply(part.scale).applyQuaternion(quaternion);
    const at = position.clone().add(off);
    const size = part.scale.x * part.scale.y * part.scale.z;
    const heavy = shard.volume * size > HEAVY;
    return body(random, from, part.scale, at, quaternion, velocityFor(at, off, heavy), heavy ? 9 : 16, {
      radius: Math.max(0.008, shard.drop * part.scale.x), rest: shard.rest,
    });
  });

  const whole = [];
  const bits = [];
  const flying = [];
  posed.forEach((part, k) => {
    // Its own numbers for each part, or the order in which pictures find the parts struck would change the pieces.
    const random = createRandom(9001 + fall.n * 131 + fall.bot + (k + 1) * 7919);
    if (atOnce.has(part.name)) {
      whole.push(null);
      bits.push(shardsOf(random, part, 0, part.position, part.quaternion, (at, off, heavy) => thrown(random, at, heavy ? 0.055 : 0.13)));
      return;
    }
    const radius = part.type === 'ball' ? part.scale.x : 0.045;
    const loose = body(random, 0, part.scale, part.position, part.quaternion, thrown(random, part.position, 0.07), 6, { radius, toStrike: true });
    whole.push({ ...loose, until: Infinity });
    bits.push([]);
    flying.push({ k, part, random });
  });

  function breakStruck({ k, part, random }, { at: from, position, quaternion, velocity }) {
    whole[k].until = from;
    bits[k] = shardsOf(random, part, from, position, quaternion, (at, off, heavy) => {
      const carried = velocity.clone().multiply(new Vector3(0.55, 0.22, 0.55));
      return carried.add(off.setLength((heavy ? 0.5 : 1.1) * (0.4 + random()))).add(new Vector3(0, random() * 0.9, 0));
    });
  }

  function advance(time) {
    let steps = 0;
    for (const one of flying) {
      const body = whole[one.k];
      if (body.until !== Infinity) continue;
      steps += body.path.advance(time);
      if (body.path.struck) breakStruck(one, body.path.struck);
    }
    for (const list of bits) for (const bit of list) if (time >= bit.from) steps += bit.path.advance(time - bit.from);
    return steps;
  }

  const told = new Uint8Array(posed.length);

  // One for each part, or a fall is some hundred landings. Written without arrays: it runs in every picture.
  function landings(time, tell) {
    for (let k = 0; k < told.length; k++) {
      if (told[k]) continue;
      let first = null;
      let at = Infinity;
      for (let j = -1; j < bits[k].length; j++) {
        const body = j < 0 ? whole[k] : bits[k][j];
        const landed = body?.path.landed;
        if (landed && body.from + landed.at < at) {
          first = landed;
          at = body.from + landed.at;
        }
      }
      if (at > time) continue;
      told[k] = 1;
      tell(at, first, LARGE.has(posed[k].type));
    }
  }

  return { hit: struckPart.name, whole, bits, advance, landings };
}
