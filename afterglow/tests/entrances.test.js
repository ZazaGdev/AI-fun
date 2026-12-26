import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createFigures } from '../src/picture/figures.js';
import { createHistory } from '../src/picture/history.js';
import { createMaterials } from '../src/picture/materials.js';
import { createStairDoors, LEAVES, openingOf } from '../src/picture/station/stair-doors.js';
import { trainAt } from '../src/picture/station/train-layout.js';
import { STEP } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { createAutopilot } from './autopilot.js';

// The player goes to and fro, or world time would crawl.
function quiet() {
  const fight = createFight(FIRST_TRAIN);
  let steps = 0;
  const step = () => {
    for (const bot of fight.bots) if (bot.state !== 'door') Object.assign(bot, { state: 'wait', timer: 1e9 });
    fight.bullets = [];
    fight.step({ yaw: 0, pitch: 0, strafe: Math.floor(steps++ / 60) % 2 ? 1 : -1 });
  };
  return { fight, step };
}

const fell = (fight, bot) => fight.fell(bot, { by: 'bullet', at: [bot.x, 1.2, bot.z], dir: [0, 0, -1], speed: 26 });

function looker() {
  const figures = createFigures(FIRST_TRAIN);
  const history = createHistory(FIRST_TRAIN);
  return (fight) => {
    history.read(fight);
    const shown = { fight, time: fight.time, bots: fight.bots.map(({ x, z }) => ({ x, z })) };
    const inTrain = figures.update(shown, history).filter((gun) => gun.elements[14] < -4.5);
    const parts = [];
    const matrix = new Matrix4();
    for (let id = 0; id < figures.mesh.instanceCount; id++) {
      if (!figures.mesh.getVisibleAt(id)) continue;
      const at = new Vector3().setFromMatrixPosition(figures.mesh.getMatrixAt(id, matrix));
      if (at.z < -4.5) parts.push(at);
    }
    return { figures: inTrain.length, guns: inTrain.map((gun) => new Vector3().setFromMatrixPosition(gun)), parts };
  };
}

const furthest = (parts, others) => Math.max(...parts.map((part) => Math.min(...others.map((other) => part.distanceTo(other)))));

function sameFigures(before, after) {
  expect(after.parts.length).toBe(before.parts.length);
  expect(furthest(after.parts, before.parts), 'a figure jumps when the bot takes over: see the rider in figures.update, src/picture/figures.js').toBeLessThan(0.02);
  expect(furthest(after.guns, before.guns)).toBeLessThan(0.02);
}

describe('the bots of the train', () => {
  const fill = 'draw who is still in fight.aboard in figures.update, src/picture/figures.js';

  it('ride in: four figures are inside from the moment it sets off, and move with it', () => {
    const { fight, step } = quiet();
    const look = looker();
    while (fight.trainAt === null) {
      expect(look(fight).figures).toBe(0);
      step();
    }
    const first = look(fight);
    expect(first.figures, fill).toBe(4);
    const set = trainAt(FIRST_TRAIN, fight.time - fight.trainAt).along;
    while (fight.time < fight.trainAt + 1.2) step();
    const later = look(fight);
    const moved = trainAt(FIRST_TRAIN, fight.time - fight.trainAt).along - set;
    expect(moved).toBeGreaterThan(5);
    expect(later.guns.map((gun, i) => gun.x - first.guns[i].x)).toEqual(Array(4).fill(expect.closeTo(moved, 4)));
  });

  it('are handed over where they stand, at the opening of the doors and when one had to wait', () => {
    const { fight, step } = quiet();
    const look = looker();
    while (fight.trainAt === null) step();
    fell(fight, fight.bots[0]);
    fell(fight, fight.bots[1]);
    let before = look(fight);
    while (fight.doorsAt === null) {
      before = look(fight);
      step();
    }
    expect(before.figures, `one step before the doors open: ${fill}`).toBe(4);
    expect([fight.bots.length, fight.aboard.length]).toEqual([6, 2]);
    const opened = look(fight);
    expect(opened.figures, 'the two that wait stay in sight').toBe(4);
    sameFigures(before, opened);

    fell(fight, fight.bots.find((bot) => bot.alive && bot.z > -4));
    before = look(fight);
    step();
    expect(fight.aboard.length).toBe(1);
    sameFigures(before, look(fight));
  });
});

function won() {
  for (let pilot = 1; pilot <= 20; pilot++) {
    const fight = createFight(FIRST_TRAIN);
    const next = createAutopilot(pilot);
    for (let i = 0; i < 120 * 200 && !fight.over; i++) fight.step(next(fight));
    if (fight.over === 'won') return fight;
  }
  throw new Error('No made-up player won. Run tests/fight.test.js: the fight itself is off.');
}

describe('the leaves at the ends of the platform', () => {
  const fight = won();
  const history = createHistory(FIRST_TRAIN);
  history.read(fight);
  const comings = fight.events.filter((event) => event.type === 'in' && ['west', 'east'].includes(event.door));
  const open = (event, time) => openingOf(FIRST_TRAIN, history, event.door, time);

  it('are shut one step before a bot comes and apart within 0.25 s of world time', () => {
    expect(comings.map((event) => event.door).sort()).toEqual(['east', 'west']);
    for (const event of comings) {
      expect(open(event, 0)).toBe(0);
      expect(open(event, event.time - STEP)).toBe(0);
      expect(open(event, event.time)).toBe(0);
      expect(open(event, event.time + 0.25)).toBe(1);
    }
  });

  it('shut again a second after the bot has gone through', () => {
    for (const event of comings) {
      const [x] = FIRST_TRAIN.doors[event.door].inside;
      const through = event.time + (Math.abs(x) - 12.7) / 2.2;
      if (history.falls.some((fall) => fall.bot === event.bot && fall.time < through)) continue;
      expect(open(event, through + LEAVES.stays - 0.01)).toBe(1);
      expect(open(event, through + LEAVES.stays + LEAVES.closes + 0.01)).toBe(0);
    }
  });

  it('stay apart for a bot that fell between them', () => {
    const calm = quiet();
    while (calm.fight.arrived < 1) calm.step();
    const bot = calm.fight.bots.at(-1);
    fell(calm.fight, bot);
    const seen = createHistory(FIRST_TRAIN);
    seen.read(calm.fight);
    expect(openingOf(FIRST_TRAIN, seen, 'west', calm.fight.time + 60)).toBe(1);
  });

  it('are two, and part in the picture to either side of the opening', () => {
    const doors = createStairDoors(FIRST_TRAIN, createMaterials(null));
    const leaves = doors.group.children;
    expect(leaves).toHaveLength(4);
    const west = comings.find((event) => event.door === 'west');
    for (const [time, apart] of [[west.time, 0], [west.time + 0.3, 0.9]]) {
      doors.update(history, time);
      doors.group.updateMatrixWorld(true);
      const at = leaves.filter((leaf) => leaf.userData.door === 'west').map((leaf) => leaf.children[0].matrixWorld.elements[14]);
      expect(at.sort((a, b) => a - b), 'the holder of a leaf must keep matrixAutoUpdate (src/picture/station/stair-doors.js)').toEqual([expect.closeTo(-apart, 6), expect.closeTo(apart, 6)]);
    }
  });
});
