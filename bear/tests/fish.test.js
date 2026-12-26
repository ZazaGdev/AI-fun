import { describe, expect, it } from 'vitest';
import { createDay } from '../src/day/day.js';
import { PLACE, STEPS_PER_SECOND } from '../src/day/numbers.js';
import { placeAt, planThrows } from '../src/day/throws.js';
import { buildFins, FIN_LODS } from '../src/fish/fins.js';
import { SPINE, poseOf, spineInto } from '../src/fish/motion.js';
import { LODS, buildBody } from '../src/fish/shape.js';
import { EYE, dayToWorld, worldToDay } from '../src/fish/space.js';
import { headAt } from '../src/body/gait.js';
import { APEX_U, POOL, WATER } from '../src/place/river-shape.js';

describe('the day in the world', () => {
  it('goes there and back', () => {
    for (const place of [[0, 0, 0], [1.3, -0.5, -1.7], [-2, -3.3, 4]]) {
      worldToDay(dayToWorld(place)).forEach((v, i) => expect(v).toBeCloseTo(place[i], 10));
    }
  });

  it('has its numbers from the falls as they are built', () => {
    const eye = headAt(100);
    const fix = 'set PLACE in src/day/numbers.js to what src/place/river-shape.js builds';
    expect(EYE.y + PLACE.lipHeight, fix).toBeCloseTo(WATER, 1);
    expect(eye.z + PLACE.lipEdge, fix).toBeCloseTo(-APEX_U, 1);
    expect(EYE.y + PLACE.pool, fix).toBeCloseTo(POOL, 1);
  });
});

describe('the salmon', () => {
  const body = buildBody(LODS.near);

  it('is a closed skin that faces out', () => {
    const place = (i) => [0, 1, 2].map((c) => body.position[i * 3 + c].toFixed(5)).join();
    const edges = new Map();
    let volume = 0;
    for (let f = 0; f < body.skinTriangles * 3; f += 3) {
      const corners = [0, 1, 2].map((k) => body.index[f + k]);
      for (let k = 0; k < 3; k++) {
        const [a, b] = [place(corners[k]), place(corners[(k + 1) % 3])];
        if (a === b) continue;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
      const [a, b, c] = corners.map((i) => body.position.slice(i * 3, i * 3 + 3));
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    expect([...edges.values()].filter((uses) => uses % 2).length, 'a ring in src/fish/shape.js is not joined to the next').toBe(0);
    expect(volume, 'the triangles of src/fish/shape.js are wound inwards: swap two corners').toBeGreaterThan(0);
  });

  it('is as long as the day says, with the triangles the card can carry', () => {
    const fins = buildFins(FIN_LODS.near);
    let [front, back] = [-1, 1];
    for (const mesh of [body, fins]) {
      for (let i = 0; i < mesh.position.length; i += 3) {
        front = Math.max(front, mesh.position[i]);
        back = Math.min(back, mesh.position[i]);
      }
    }
    expect(front - back).toBeGreaterThan(0.95);
    expect(front - back).toBeLessThan(1.05);
    expect((body.index.length + fins.index.length) / 3).toBeLessThanOrEqual(12000);
  });

  it('keeps its length however the spine bends', () => {
    const spine = new Float32Array(SPINE.samples * 4);
    for (const curl of [-2.4, 0, 2.4]) {
      for (const arch of [0, 1.2]) {
        for (let phase = 0; phase < 6; phase += 0.7) {
          spineInto(spine, 0, { curl, arch, wave: 0.5, phase });
          let long = 0;
          for (let i = 1; i < SPINE.samples; i++) {
            const d = (c) => spine[i * 4 + c] - spine[(i - 1) * 4 + c];
            long += Math.hypot(d(0), d(1), d(3));
          }
          const straight = SPINE.to - SPINE.from;
          expect(Math.abs(long - straight) / straight).toBeLessThan(0.02);
        }
      }
    }
  });
});

function picture(seed, seconds) {
  const day = createDay({ seed, day: 1, hazards: false });
  day.step({});
  day.step({ press: true });
  while (day.state.phase !== 'fishing') day.step({});
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) day.step({});
  return day.state.things.map((thing) => poseOf(thing, day.state.time));
}

describe('the picture of a day', () => {
  it('is the same for the same day', () => {
    const one = picture(3, 16.2);
    expect(one.length).toBeGreaterThan(0);
    expect(picture(3, 16.2)).toEqual(one);
  });

  it('has only salmon while the hazards are not made', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(planThrows(seed, 3, false).every((t) => t.kind === 'salmon' || t.kind === 'golden')).toBe(true);
    }
  });
});

describe('the flight as it is drawn', () => {
  it.each([[1, false], [4, false], [8, false], [1, true], [4, true], [8, true]])('never jumps, on day %i, clicked: %s', (day, clicked) => {
    let landings = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const game = createDay({ seed, day, hazards: false });
      while (game.state.phase !== 'fishing') game.step();
      const slid = new Map();
      let before = new Map();
      for (let n = 0; game.state.phase === 'fishing'; n++) {
        for (const event of game.step({ press: clicked && n % 97 === 0, anywhere: true, yaw: 0, pitch: -0.3 })) if (event.type === 'slide') slid.set(event.id, game.state.time);
        const now = new Map(game.state.things.map((thing) => [thing.id, poseOf(thing, game.state.time, slid.get(thing.id)).position]));
        for (const [id, place] of now) {
          const from = before.get(id);
          if (!from) continue;
          const far = Math.hypot(...place.map((v, i) => v - from[i]));
          // Not less, because a fish that lands is lifted off the stones by half its height at once, hidden by the splash.
          if (far > 0.2) throw new Error(`Fish ${id} of seed ${seed} jumps ${far.toFixed(2)} m in one step: see beside and down in src/fish/motion.js`);
        }
        before = now;
      }
      landings += slid.size;
    }
    if (!clicked) expect(landings).toBeGreaterThan(20);
  }, 30000);
});

describe('the way up', () => {
  // Water leaving the lip at 1 m/s, because a fish between it and the rock would be under the falls.
  const fallen = (depth) => Math.sqrt((2 * depth) / 9.81);

  it('passes neither through the lip nor through the water falling from it', () => {
    let worst = null;
    for (let seed = 1; seed <= 200; seed++) {
      for (const day of [1, 5]) {
        for (const thrown of planThrows(seed, day)) {
          const top = thrown.velocity[1] / thrown.gravity;
          for (let t = 0; t < top; t += 0.02) {
            const [, y, z] = placeAt(thrown, t);
            const past = PLACE.lipEdge - z;
            const depth = PLACE.lipHeight - y;
            const clear = past < 0 ? -depth : depth <= 0 ? 1 : past - fallen(depth) * 0.9;
            if (!worst || clear < worst.clear) worst = { clear, seed, day, z, y };
          }
        }
      }
    }
    expect(worst.clear, `throw further out, see THROWS.startAhead: ${JSON.stringify(worst)}`).toBeGreaterThan(0);
  });
});
