import { describe, expect, it } from 'vitest';
import { brightness, colourAt } from '../src/picture/colours.js';
import { hash } from '../src/picture/hash.js';
import { createScaler } from '../src/picture/scaler.js';
import { sixteenTrails } from '../src/picture/scenes.js';
import { adaptOf, brightestLines, createHistory, MOST_LINES, reachOf } from '../src/picture/trails.js';
import { edgePull, EDGE } from '../src/play/input.js';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { length, minus } from '../src/sim/geometry.js';
import { createCues } from '../src/sound/cues.js';
import { samplesOf, SOUNDS } from '../src/sound/synth.js';

describe('trails', () => {
  it('lose half their light in 1.1 s of world time and stay white at the bullet', () => {
    expect(brightness(1.1)).toBeCloseTo(0.5, 9);
    expect(colourAt('player', 0)).toEqual([1, 1, 1]);
    const [r, g, b] = colourAt('player', 3);
    expect(b).toBeGreaterThan(Math.max(r, g));
  });

  it('are never red', () => {
    for (const by of ['player', 'bot']) for (let age = 0; age < 7; age += 0.01) {
      const [r, g, b] = colourAt(by, age);
      expect(r > 0.3 && g < r * 0.25 && b < r * 0.5).toBe(false);
    }
  });

  it('begin with the hanging bullet, whose light is already on its way', () => {
    const fight = createFight(FIRST_TRAIN);
    const history = createHistory();
    history.read(fight);
    const [bullet] = fight.bullets;
    const trail = history.trails.get(bullet.id);
    const reach = reachOf(trail, fight.time);
    expect(reach.head).toBeCloseTo(length(minus(bullet.at, trail.from)), 6);
    expect(reach.head).toBeGreaterThan(1);
  });

  it('give the shader at most sixteen lines, and the same from the same events', () => {
    const { time, events } = sixteenTrails();
    const more = [...events, ...sixteenTrails(time + 0.01).events.map((event) => ({ ...event, id: event.id + 100 }))];
    const lines = (list) => {
      const history = createHistory();
      history.read({ events: list, bullets: [], bots: [] });
      return brightestLines(history.trails, time + 0.02, [0, 1.6, 0]);
    };
    expect(lines(events)).toHaveLength(16);
    expect(lines(more)).toHaveLength(MOST_LINES);
    expect(lines(more)).toEqual(lines(more));
  });

  it('never add up to a white room', () => {
    const line = { long: 4, pieces: [[0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]] };
    const thrown = (count) => count * adaptOf(Array(count).fill(line));
    expect(adaptOf([line])).toBe(1);
    expect(thrown(16)).toBeLessThan(2);
    expect(thrown(16)).toBeGreaterThan(thrown(1));
  });

  it('seed their sparks from the event, not from chance', () => {
    expect(hash(12, 3)).toBe(hash(12, 3));
    expect(hash(12, 3)).not.toBe(hash(13, 3));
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
