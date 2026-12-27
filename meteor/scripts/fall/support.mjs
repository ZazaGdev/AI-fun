// Upper walls and floors must go when what carries them has gone, and by no timer of their storey.
import { nearPairs } from './overlap.mjs';
import { boundsOf } from './hulls.mjs';

const TOUCH = 0.06;
// A wall part may hang on by one neighbour beside it, as over a window, and no further.
const MOST_SIDEWAYS = 1;
// What stands on a floor or hangs on nothing is not held by what is merely beside it.
const ONLY_BELOW = new Set(['furniture', 'block', 'tank', 'cloth', 'dish']);
const MASONRY = new Set(['shard', 'column']);

export function supportOf(bodies, standing, ground) {
  const statics = standing.map((points) => boundsOf(points));
  const items = bodies.map(({ low, high }) => ({ low: low.map((v) => v - TOUCH / 2), high: high.map((v) => v + TOUCH / 2) }))
    .concat(statics.map(({ low, high }) => ({ low: low.map((v) => v - TOUCH / 2), high: high.map((v) => v + TOUCH / 2) })));
  const carries = bodies.map(() => []);
  const anchored = bodies.map(({ low, middle }) => low[1] < ground(middle[0], middle[2]) + 0.2);
  const link = (below, above) => {
    if (above >= bodies.length) return;
    const a = bodies[above];
    if (below >= bodies.length) {
      const top = statics[below - bodies.length].high[1];
      // From under it, or at its side as a stump is for the wall that was cut from it.
      if (top < a.middle[1] || !ONLY_BELOW.has(a.kind)) anchored[above] = true;
      return;
    }
    const s = bodies[below];
    const rise = a.middle[1] - s.middle[1];
    if (rise > 0.15 && s.middle[1] < a.low[1] + 0.3) carries[below].push([above, 0]);
    else if (!ONLY_BELOW.has(a.kind) && s.low[1] < a.high[1] - 0.05 && s.high[1] > a.low[1] + 0.05 && !ONLY_BELOW.has(s.kind)) carries[below].push([above, a.kind === 'lid' && MASONRY.has(s.kind) ? 0 : 1]);
  };
  nearPairs(items, (i, j) => {
    link(i, j);
    link(j, i);
  });
  return { carries, anchored };
}

export function heldBy({ carries, anchored }, gone) {
  const cost = new Int8Array(carries.length).fill(99);
  let now = [], next = [];
  for (let i = 0; i < carries.length; i++) {
    if (!anchored[i] || gone[i]) continue;
    cost[i] = 0;
    now.push(i);
  }
  for (let sideways = 0; sideways <= MOST_SIDEWAYS; sideways++) {
    for (let k = 0; k < now.length; k++) {
      const i = now[k];
      if (cost[i] < sideways) continue;
      for (const [to, more] of carries[i]) {
        const total = sideways + more;
        if (gone[to] || total > MOST_SIDEWAYS || cost[to] <= total) continue;
        cost[to] = total;
        (more ? next : now).push(to);
      }
    }
    [now, next] = [next, []];
  }
  return cost;
}
