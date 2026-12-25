import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { DOWN, LIMIT, REACH, boxOf, depthOf, joltAt, joltPlan } from '../src/blast/jolt.js';
import { blastsOf } from '../src/blast/script.js';
import { craterAt } from '../src/blast/crater.js';
import { SQUARES, centreOf } from '../src/field/layout.js';
import { soilHeight } from '../src/field/soil-height.js';
import { restOf } from '../src/play/motion.js';

const whole = () => 1;

function lost(seed, mines, open = []) {
  const blasts = blastsOf({ mines, hit: mines[0], seed, start: 10 });
  const lying = (square) => !mines.includes(square) && !open.includes(square);
  return { blasts, lying, plan: joltPlan({ seed, blasts, lying, numbered: (square) => open.includes(square) }) };
}

const MINES = [42, 33, 50, 11, 20, 64, 70, 8, 58, 25];
const OPEN = [40, 41, 49, 51, 32];
const GAMES = [lost(7, MINES, OPEN), lost(3, [40, 30, 50, 32, 48], []), lost(11, [0, 1, 10, 80], [])];

const poseAt = (sod, now) => {
  const pose = joltAt(sod, now, new Float32Array(12));
  return { pose, box: boxOf(pose[0], pose[1], pose[2], new Quaternion(pose[4], pose[5], pose[6], pose[7])) };
};

const restBox = (square) => {
  const { position, quaternion } = restOf(square);
  return boxOf(position.x, position.y, position.z, quaternion);
};

const settledAfter = (sod) => (sod.thrown ? sod.thrown.at + 1 : sod.hits.at(-1).at + DOWN);

describe('the sods beside a blast', () => {
  it('are the ones nearer than the reach, and no open square or mine', () => {
    for (const { blasts, lying, plan } of GAMES) {
      for (let square = 0; square < SQUARES; square++) {
        const [x, z] = centreOf(square);
        const near = blasts.some((blast) => Math.hypot(x - blast.x, z - blast.z) < REACH - 0.02);
        if (near && lying(square)) expect(plan.has(square), `square ${square}`).toBe(true);
        if (!lying(square)) expect(plan.has(square), `square ${square}`).toBe(false);
      }
    }
  });

  it('are at rest again soon after, and stay pushed and crooked within the limits', () => {
    for (const { plan } of GAMES) {
      for (const sod of plan.values()) {
        const end = settledAfter(sod);
        const a = poseAt(sod, end).pose;
        const b = poseAt(sod, end + 30).pose;
        for (let i = 0; i < 12; i++) expect(b[i]).toBeCloseTo(a[i], 5);
        if (sod.thrown) continue;
        const rest = restOf(sod.square);
        expect(Math.hypot(a[0] - rest.position.x, a[2] - rest.position.z)).toBeLessThanOrEqual(LIMIT.push + 1e-6);
        const up = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(a[4], a[5], a[6], a[7]));
        const before = new Vector3(0, 1, 0).applyQuaternion(rest.quaternion);
        expect(up.angleTo(before)).toBeLessThanOrEqual(LIMIT.tilt + 0.01);
      }
    }
  });

  it('leave their place as they are hit', () => {
    const [{ plan }] = GAMES;
    const sod = [...plan.values()].find((one) => !one.thrown && !one.held);
    const jumped = poseAt(sod, sod.hits[0].at + 0.15).pose;
    expect(jumped[1] - restOf(sod.square).position.y).toBeGreaterThan(0.015);
  });

  it('keep every corner above the soil and the craters once they lie', () => {
    for (const { blasts, plan } of GAMES) {
      for (const sod of plan.values()) {
        const { box } = poseAt(sod, settledAfter(sod) + 5);
        const rest = restBox(sod.square);
        for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const cornerOf = ({ centre, axes: [ax, ay, az] }) => centre.clone().addScaledVector(ax, u * 0.275).addScaledVector(ay, -0.05).addScaledVector(az, v * 0.275);
          const at = cornerOf(box);
          const floor = soilHeight(at.x, at.z) + craterAt(at.x, at.z, blasts, 1e9, whole);
          expect(at.y, `square ${sod.square}`).toBeGreaterThanOrEqual(Math.min(floor, cornerOf(rest).y) - 0.004);
        }
      }
    }
  });

  it('never stand deeper in each other than 3.5 cm, on the way or at rest', () => {
    for (const { blasts, lying, plan } of GAMES) {
      for (const now of [...blasts.flatMap((blast) => [blast.at + 0.05, blast.at + 0.15, blast.at + 0.3]), 40]) {
        const boxes = Array.from({ length: SQUARES }, (_, square) => square).filter(lying).map((square) => {
          const sod = plan.get(square);
          // Left out because one in the air may pass through the place of another.
          const flying = sod?.thrown && now > sod.thrown.at && now < sod.thrown.at + sod.thrown.duration;
          return flying ? null : { square, box: sod ? poseAt(sod, now).box : restBox(square) };
        }).filter(Boolean);
        boxes.forEach((a, i) => {
          for (const b of boxes.slice(i + 1)) expect(depthOf(a.box, b.box), `squares ${a.square} and ${b.square} at ${now.toFixed(2)}`).toBeLessThanOrEqual(LIMIT.overlap);
        });
      }
    }
  });

  it('lose one or two of their eight, which lie half a metre away or more and on no number', () => {
    let thrown = 0;
    for (const { blasts, plan } of GAMES) {
      const gone = [...plan.values()].filter((sod) => sod.thrown);
      thrown += gone.length;
      expect(gone.length).toBeLessThanOrEqual(2 * blasts.length);
      for (const sod of gone) {
        const { pose } = poseAt(sod, 60);
        const rest = restOf(sod.square).position;
        expect(Math.hypot(pose[0] - rest.x, pose[2] - rest.z)).toBeGreaterThan(0.44);
        expect(pose[3]).toBe(1);
      }
    }
    expect(thrown).toBeGreaterThan(8);
    const [{ plan }] = GAMES;
    for (const sod of plan.values()) {
      if (!sod.thrown) continue;
      for (const square of OPEN) {
        const [x, z] = centreOf(square);
        expect(Math.max(Math.abs(sod.thrown.position.x - x), Math.abs(sod.thrown.position.z - z))).toBeGreaterThanOrEqual(0.42);
      }
    }
  });

  it('are the same with the same seed, and none with no blast, as after R', () => {
    const again = lost(7, MINES, OPEN).plan;
    for (const [square, sod] of GAMES[0].plan) expect([...poseAt(again.get(square), 14.3).pose]).toEqual([...poseAt(sod, 14.3).pose]);
    expect(joltPlan({ seed: 7, blasts: [], lying: () => true }).size).toBe(0);
  });

  it('carry a burnt side towards their crater', () => {
    const [{ blasts, plan }] = GAMES;
    for (const sod of plan.values()) {
      const { pose } = poseAt(sod, 30);
      expect(Math.hypot(pose[10], pose[11])).toBeGreaterThan(0.2);
      if (sod.hits.length > 1) continue;
      const [x, z] = centreOf(sod.square);
      const blast = blasts.find((one) => Math.hypot(one.x - x, one.z - z) < REACH);
      expect(pose[10] * (blast.x - x) + pose[11] * (blast.z - z)).toBeGreaterThan(0);
    }
  });
});
