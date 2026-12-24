import { GONE } from '../city/pieces.js';
import { createBend, createPlant, leanOf, stepBend, stepLimp } from './bend.js';
import { seeded } from './breaking.js';
import { spun, times } from './parts.js';

// Needed because the copy of the water is 6 to 8 steps old, and a front of 15 m/s runs two metres in that time: without a look
// that far up the current a tree stood still for a while in a wall of water.
const LATE = { metres: 2, seconds: 0.12 };

const tilt = ([x, z]) => {
  const angle = Math.hypot(x, z);
  if (!angle) return [0, 0, 0, 1];
  const s = Math.sin(angle / 2) / angle;
  return [z * s, 0, -x * s, Math.cos(angle / 2)];
};

export function createTrees({ pieces, plants, water, fate }) {
  const { bending, grown } = plants;
  const all = grown.map(({ id, wood }) => {
    const { at, size, turn } = pieces.list[id];
    const share = seeded(id, 7);
    const made = wood && createPlant({ ...wood, root: { ...wood.root, most: wood.root.most * (0.6 + 0.8 * share), tears: (wood.root.tears ?? Infinity) * (0.75 + 0.5 * share) } });
    return { id, tall: size[1], foot: [at[0], at[1] - size[1] / 2, at[2]], yaw: turn, made, bend: null };
  });
  const flow = { level: 0, depth: 0, u: 0, w: 0 };
  const take = ({ level, depth, u, w }) => { if (depth > flow.depth) Object.assign(flow, { level, depth, u, w }); };
  function waterAt([x, foot, z], tall) {
    flow.depth = 0;
    const here = water(x, z);
    if (here) take(here);
    if (tall > LATE.metres) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const up = water(x + a * LATE.metres, z + b * LATE.metres);
      if (up && -(a * up.u + b * up.w) * LATE.seconds > LATE.metres * 0.6) take(up);
    }
    if (!flow.depth) return null;
    flow.depth = Math.max(0, flow.level - foot);
    return flow;
  }
  const own = ([, y, , w], [x, z]) => {
    const [a, , b] = spun([0, -y, 0, w], [x, 0, z]);
    return [a, b];
  };

  return {
    all,
    leanOf: (id) => leanOf(all[id - all[0].id].bend),
    step() {
      const torn = [];
      for (const one of all) {
        const { id, foot, bend, made } = one;
        const free = fate().get(id) === 'body' && (made || pieces.where(id).at[0] !== Math.fround(foot[0]));
        const here = free ? null : waterAt(foot, one.tall);
        if (bend.still && !here) continue;
        if (made) stepBend(bend, made, here, free);
        else stepLimp(bend, one, here);
        bending.set(id, own(one.yaw, bend.stem), own(one.yaw, bend.crown));
        if (free || !made || !(bend.root[0] || bend.root[1])) continue;
        const { state } = pieces.where(id);
        if (state === GONE) continue;
        const turn = times(tilt(bend.root), one.yaw);
        const by = spun(turn, [0, one.tall / 2, 0]);
        pieces.place(id, foot.map((v, k) => v + by[k]), turn);
        if (bend.torn) torn.push({ piece: pieces.list[id], speed: [bend.rootPace[0] * by[1], 0, bend.rootPace[1] * by[1]], spin: [bend.rootPace[1], 0, -bend.rootPace[0]] });
      }
      return torn;
    },
    restart() {
      for (const one of all) {
        one.bend = createBend();
        bending.set(one.id, [0, 0], [0, 0]);
      }
    },
  };
}
