import { BufferGeometry, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { alongPath, solidsForPieces } from '../src/picture/fall.js';
import { createShards } from '../src/picture/figures.js';
import { fracture } from '../src/picture/fracture.js';
import { createHistory, TRAIL, trailAt } from '../src/picture/history.js';
import { createMaterials } from '../src/picture/materials.js';
import { createTrain } from '../src/picture/station/train.js';
import { PARTS } from '../src/picture/parts.js';
import { breaksAtOnce, neighboursOf, piecesOf } from '../src/picture/pieces.js';
import { poseOf } from '../src/picture/pose.js';
import { createScaler } from '../src/picture/scaler.js';
import { trainAt, trainLayout } from '../src/picture/station/train-layout.js';
import { edgePull, EDGE } from '../src/play/input.js';
import { BOTS } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { length, minus } from '../src/sim/geometry.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { createCues } from '../src/sound/cues.js';
import { samplesOf, SOUNDS } from '../src/sound/synth.js';
import { createAutopilot } from './autopilot.js';

function played(pilot = 3, most = 120 * 200) {
  const fight = createFight(FIRST_TRAIN);
  const next = createAutopilot(pilot);
  const inputs = [];
  while (!fight.over && inputs.length < most) {
    const input = next(fight);
    inputs.push(input);
    fight.step(input);
  }
  return { fight, inputs };
}

const { fight: whole, inputs } = played();

// The same fight again, its picture built step by step, as a replay builds it.
function builtInSteps() {
  const fight = createFight(FIRST_TRAIN);
  const history = createHistory(FIRST_TRAIN);
  history.read(fight);
  for (const input of inputs) {
    fight.step(input);
    history.read(fight);
  }
  return history;
}

function builtAtOnce() {
  const fight = createFight(FIRST_TRAIN);
  const history = createHistory(FIRST_TRAIN);
  history.read(fight);
  for (const input of inputs) fight.step(input);
  history.read(fight);
  return history;
}

const stepped = builtInSteps();
const at = builtAtOnce();
const times = Array.from({ length: 40 }, (_, i) => (whole.time * i) / 40);

describe('trails', () => {
  it('are the same at the same world time, however the fight was watched', () => {
    expect(stepped.trails.size).toBeGreaterThan(8);
    for (const time of times) {
      const list = (history) => [...history.trails.values()].map((trail) => [trail.id, trailAt(trail, time)]);
      expect(list(stepped)).toEqual(list(at));
    }
  });

  it('are never longer than 3.5 m and are gone 0.8 s after the bullet ended', () => {
    for (const trail of at.trails.values()) {
      for (const time of times) {
        const reach = trailAt(trail, time);
        if (reach) expect(reach.head - reach.tail).toBeLessThanOrEqual(TRAIL.long + 1e-9);
      }
      if (trail.length === null) continue;
      const ended = trail.born + trail.length / trail.speed;
      expect(trailAt(trail, ended + TRAIL.stays * 0.99)).not.toBeNull();
      expect(trailAt(trail, ended + TRAIL.stays * 1.01)).toBeNull();
    }
  });

  it('begin with the hanging bullet, already on its way', () => {
    const fight = createFight(FIRST_TRAIN);
    const history = createHistory(FIRST_TRAIN);
    history.read(fight);
    const [bullet] = fight.bullets;
    const reach = trailAt(history.trails.get(bullet.id), fight.time);
    expect(reach.head).toBeCloseTo(length(minus(bullet.at, history.trails.get(bullet.id).from)), 6);
    expect(reach.head).toBeGreaterThan(1);
    expect(reach.flying).toBe(true);
  });
});

describe('pieces of a fallen figure', () => {
  const shards = createShards();
  const position = new Vector3();
  const quaternion = { set() { return this; }, normalize() { return this; } };
  const made = (history) => history.falls.map((fall) => {
    const pieces = piecesOf(fall, FIRST_TRAIN, shards);
    pieces.advance(Infinity);
    return pieces;
  });
  const fromStepped = made(stepped);
  const fromOnce = made(at);
  const names = poseOf({ x: 0, z: 0, facing: 0 }).parts.map((part) => part.name);
  const told = (falls) => falls.map(({ hit, whole, bits }) => [hit, ...[...whole, ...bits.flat()].map((body) => body
    && [body.from, body.until, [...body.path.path.subarray(0, body.path.length * 7)]])]);

  function watched(fall, apart) {
    const pieces = piecesOf(fall, FIRST_TRAIN, shards);
    const steps = [];
    for (let time = 0; time < 5; time += apart) steps.push(pieces.advance(time));
    return { pieces, steps };
  }

  it('are the same at the same world time, however the fight was watched', () => {
    expect(fromOnce.length).toBeGreaterThan(2);
    expect(told(fromStepped)).toEqual(told(fromOnce));
    for (const apart of [1 / 144, 1 / 29, 0.7]) expect(told(at.falls.map((fall) => watched(fall, apart).pieces)), `${apart} s apart`).toEqual(told(fromOnce));
  });

  // A step takes about half a microsecond, so that this many are well under 3 ms. Worked out all at once, one fall was
  // 25 ms, which was a hitch at the best moment of the game.
  it('cost each picture little, also when two bots fall together', () => {
    const most = 1500;
    const [first, second] = at.falls.map((fall) => watched(fall, 1 / 30).steps);
    first.forEach((steps, i) => expect(steps + second[i], `picture ${i}: see advance in src/picture/pieces.js`).toBeLessThan(most));
    expect(first.reduce((sum, steps) => sum + steps, 0), 'and it is all worked out in the end').toBeGreaterThan(5000);
  });

  it('break at the hit where they were hit and next to it, and everywhere else when they strike something', () => {
    for (const { hit, whole, bits } of fromOnce) {
      const atOnce = breaksAtOnce(hit);
      expect(neighboursOf(hit).size).toBeGreaterThanOrEqual(3);
      for (const name of ['head', 'chest', 'hips']) expect(whole[names.indexOf(name)], `${name} flies whole`).toBeNull();
      names.forEach((name, k) => {
        if (atOnce.has(name)) {
          expect(whole[k], name).toBeNull();
          expect(bits[k].every((bit) => bit.from === 0), name).toBe(true);
        } else {
          expect(bits[k].every((bit) => bit.from === whole[k].until), name).toBe(true);
        }
        if (whole[k]) expect(whole[k].until, `${name} is left lying whole`).toBeLessThan(3);
        expect(bits[k].length, name).toBeGreaterThanOrEqual(2);
      });
    }
  });

  it('are cut with flat faces that show the inside, a few large and many small', () => {
    for (const type of ['head', 'chest', 'hips', 'thigh']) {
      const volumes = shards[type].map((shard) => shard.volume).sort((a, b) => b - a);
      expect(volumes.length, type).toBeGreaterThanOrEqual(7);
      expect(volumes[0] / volumes[volumes.length - 1], type).toBeGreaterThan(5);
      expect(volumes[Math.floor(volumes.length / 2)], `${type}: the middle one is small`).toBeLessThan(volumes.reduce((sum, v) => sum + v, 0) / volumes.length * 1.01);
      for (const shard of shards[type]) expect(shard.inner.some(Boolean), type).toBe(true);
    }
  });

  it('stay lying, enough of them large enough to be seen, near where the bot stood', () => {
    fromOnce.forEach(({ bits }, i) => {
      const fall = at.falls[i];
      let near = 0;
      names.forEach((name, k) => bits[k].forEach((bit, j) => {
        const type = poseOf(fall).parts[k].type;
        if (type === 'ball' || shards[type][j].volume < 1e-4) return;
        alongPath(bit.path, 6, position, quaternion);
        if (Math.hypot(position.x - fall.x, position.z - fall.z) < 2.5) near++;
      }));
      expect(near, `fall ${i}: see the share of the bullet's speed in src/picture/pieces.js`).toBeGreaterThanOrEqual(12);
    });
  });

  it('come to lie, not below what is under them and not inside a column or a kiosk', () => {
    const solids = solidsForPieces(FIRST_TRAIN);
    for (const { bits } of fromOnce) {
      for (const body of bits.flat()) {
        alongPath(body.path, 3.9, position, quaternion);
        expect(position.y).toBeGreaterThan(-1.75);
        const later = position.clone();
        alongPath(body.path, 60, position, quaternion);
        expect(position.distanceTo(later)).toBeLessThan(0.2);
        for (const box of solids) {
          const inside = [position.x, position.y, position.z].every((v, i) => v > box.min[i] + 0.01 && v < box.max[i] - 0.01);
          expect(inside, `at ${position.toArray().map((v) => v.toFixed(2))} in a ${box.kind} (${box.min} to ${box.max}): see pushOut in src/picture/fall.js`).toBe(false);
        }
      }
    }
  });

  it('keep the whole of a part between them when it is cut', () => {
    const volume = (geometry) => {
      const source = geometry instanceof BufferGeometry && geometry.index ? geometry.toNonIndexed() : geometry;
      const p = source.attributes.position;
      let sum = 0;
      const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i);
        b.fromBufferAttribute(p, i + 1);
        c.fromBufferAttribute(p, i + 2);
        sum += a.dot(b.cross(c)) / 6;
      }
      return sum;
    };
    for (const type of ['chest', 'head', 'thigh']) {
      const cut = fracture(PARTS[type](), 8, 5);
      expect(cut.reduce((sum, shard) => sum + shard.volume, 0) / volume(PARTS[type]())).toBeCloseTo(1, 2);
    }
  });
});

describe('a figure', () => {
  it('holds its gun on the line the fight fires along, its mouth ahead of where the bullet starts', () => {
    const { gun } = poseOf({ x: 0, z: 0, facing: 0, raised: 1 });
    const muzzle = new Vector3(0, 0.046 * 1.2, -0.182 * 1.2).applyMatrix4(gun);
    expect(Math.hypot(muzzle.x - BOTS.muzzle.right, muzzle.y - BOTS.hand)).toBeLessThan(0.08);
    expect(-muzzle.z).toBeGreaterThan(BOTS.muzzle.ahead);
    expect(-muzzle.z).toBeLessThan(BOTS.muzzle.ahead + 0.3);
  });

  it('does not slide its feet: the foot on the floor stays where it is while the body goes on', () => {
    const [x, z] = FIRST_TRAIN.places.south;
    const foot = (remaining) => {
      const { parts } = poseOf({ x, z: z + remaining, facing: 0, remaining });
      return new Vector3().setFromMatrixPosition(parts.find((part) => part.name === 'foot0').matrix);
    };
    const matrix = new Matrix4();
    let still = 0;
    for (let remaining = 3; remaining > 0.6; remaining -= 0.02) {
      const [a, b] = [foot(remaining), foot(remaining - 0.02)];
      matrix.identity();
      if (a.y < 0.04 && b.y < 0.04) {
        expect(Math.abs(a.z - b.z)).toBeLessThan(0.004);
        still++;
      }
    }
    expect(still).toBeGreaterThan(40);
  });
});

describe('the train', () => {
  const layout = trainLayout(FIRST_TRAIN);

  it('is the same at the same time since it set off, and ends at rest with its doors open at the bots', () => {
    const { glide, opens, slide, doors } = FIRST_TRAIN.train;
    for (let since = 0; since < 4; since += 0.13) expect(trainAt(FIRST_TRAIN, since)).toEqual(trainAt(FIRST_TRAIN, since));
    expect(trainAt(FIRST_TRAIN, 0).along).toBeCloseTo(-FIRST_TRAIN.train.comesFrom, 6);
    const rest = trainAt(FIRST_TRAIN, glide + opens + slide + 1);
    expect(rest.along).toBeCloseTo(0, 6);
    expect(rest.open).toBeCloseTo(layout.half, 6);
    expect(layout.doors).toEqual(doors.map((name) => FIRST_TRAIN.doors[name].inside[0]));
  });

  it('slides its doors open in the picture', () => {
    const { glide, opens, slide } = FIRST_TRAIN.train;
    const train = createTrain(FIRST_TRAIN, createMaterials(null));
    const leaves = train.group.children.filter((each) => !each.isMesh);
    expect(leaves).toHaveLength(2);
    train.update({ trainAt: 0 }, glide + opens + slide + 1);
    train.group.updateMatrixWorld(true);
    for (const leaf of leaves) {
      const [mesh] = leaf.children;
      expect(mesh.matrixWorld.elements[12], 'a door leaf did not move: its holder must keep matrixAutoUpdate (src/picture/station/train.js)').toBeCloseTo(leaf.userData.way * layout.half, 6);
    }
  });

  it('has three carriages with windows between their doors', () => {
    expect(layout.cars.map((car) => car.doors.length)).toEqual([1, 2, 1]);
    for (const car of layout.cars) {
      expect(car.windows.length).toBeGreaterThan(1);
      for (const [from, to] of car.windows) for (const x of car.doors) expect(to < x - layout.half || from > x + layout.half).toBe(true);
    }
  });
});

describe('a slow card', () => {
  const play = (scaler, seconds, screen, card) => {
    for (let time = 0, i = 0; time < seconds; i++) {
      const took = Math.max(screen, card(scaler.scale ** 2)) + (i % 2 ? 0.0002 : -0.0002);
      scaler.took(took);
      time += took;
    }
    return scaler.scale;
  };

  it('is not what a slow screen is: the picture stays full when the screen sets the pace', () => {
    for (const rate of [144, 60, 50, 48, 30]) expect(play(createScaler(), 60, 1 / rate, () => 0.005), `${rate} Hz`).toBe(1);
  });

  it('gets a smaller picture, just as small as it needs', () => {
    const scale = play(createScaler(), 60, 1 / 60, (share) => 0.004 + 0.02 * share);
    expect(scale).toBeLessThan(1);
    expect(scale).toBeGreaterThan(0.6);
    expect(play(createScaler(), 60, 1 / 50, (share) => 0.003 + 0.035 * share)).toBeLessThan(1);
  });

  it('is helped within a minute also at three pictures a second, and a hidden tab changes nothing', () => {
    expect(play(createScaler(), 60, 1 / 60, (share) => 0.33 * share)).toBe(0.5);
    const scaler = createScaler();
    for (let i = 0; i < 1000; i++) scaler.took(i % 100 ? 1 / 60 : 30);
    expect(scaler.scale).toBe(1);
  });
});

describe('a view without a mouse lock', () => {
  it('turns only in the outer 12 % of the picture', () => {
    expect(EDGE.share).toBe(0.12);
    expect(edgePull(500, 1000)).toBe(0);
    expect(edgePull(121, 1000)).toBe(0);
    expect(edgePull(60, 1000)).toBeCloseTo(-0.5);
    expect(edgePull(1000, 1000)).toBe(1);
  });
});

describe('sounds', () => {
  it('are made by code, each of them audible and within range', () => {
    for (const name of Object.keys(SOUNDS)) {
      const samples = samplesOf(name, 8000);
      expect(Math.max(...samples.map(Math.abs))).toBeCloseTo(1, 5);
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.1);
    }
  });

  it('are asked for by the events, and the opening shot makes none', () => {
    const fight = createFight(FIRST_TRAIN);
    const cues = createCues();
    const shown = () => ({ fight, x: fight.player.x, z: fight.player.z, yaw: 0 });
    expect(cues(shown())).toEqual([]);
    fight.step({ forward: 0, strafe: 0, yaw: 0, pitch: 0, trigger: true });
    expect(cues(shown()).map((cue) => cue.name)).toContain('shot');
  });
});
