import { HIT_POINT, ease } from '../event/script.js';

const SOUND = 340;

// Seconds after the hit, then from, to and fov. The first key of a film is the view itself.
const FILMS = {
  terrace: [
    [1.2],
    [5, [403, 53, 24], [150, 40, 4], 48],
    [10, [445, 76, 35], [152, 82, 8], 52],
    [30, [700, 170, 80], [175, 200, 30], 58],
    [60, [900, 235, 100], [190, 285, 60], 62],
    [100, [980, 285, 10], [240, 320, 130], 65],
    [140, [1000, 310, -70], [290, 325, 280], 68],
    [172, [985, 305, -65], [295, 315, 270], 68],
    [228, [306, 70, 63], [150, 14, 4], 50],
  ],
  above: [
    [1.2],
    [5, [-82, 101, 184], [162, 36, 0], 47],
    [10, [-115, 118, 208], [160, 78, 6], 51],
    [30, [-285, 175, 345], [175, 200, 30], 58],
    [60, [-430, 230, 455], [190, 250, 60], 60],
    [130, [-430, 230, 455], [270, 290, 180], 60],
    [172, [-220, 160, 310], [290, 240, 190], 58],
    [210, [22, 70, 126], [150, 14, 4], 50],
  ],
};

const flat = (from, to, fov) => [...from, ...to, fov];

// Slopes after Fritsch and Carlson, so that the path never swings past a key and rests where two keys agree.
function curve(keys) {
  const slopes = keys.map(([at, values], k) => values.map((v, c) => {
    const [before, after] = [keys[k - 1], keys[k + 1]];
    if (!before || !after) return 0;
    const [wa, wb] = [at - before[0], after[0] - at];
    const [a, b] = [(v - before[1][c]) / wa, (after[1][c] - v) / wb];
    if (a * b <= 0) return 0;
    const [p, q] = [2 * wb + wa, wb + 2 * wa];
    return (p + q) / (p / a + q / b);
  }));
  return (since) => {
    if (since <= keys[0][0]) return keys[0][1];
    if (since >= keys.at(-1)[0]) return keys.at(-1)[1];
    const k = keys.findLastIndex(([at]) => at <= since);
    const wide = keys[k + 1][0] - keys[k][0];
    const u = (since - keys[k][0]) / wide;
    const [u2, u3] = [u * u, u * u * u];
    return keys[k][1].map((v, c) => (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * wide * slopes[k][c]
      + (3 * u2 - 2 * u3) * keys[k + 1][1][c] + (u3 - u2) * wide * slopes[k + 1][c]);
  };
}

const made = new WeakMap();

function pathOf(spot) {
  if (!made.has(spot)) {
    const own = flat(spot.from, spot.to, spot.fov ?? 58);
    made.set(spot, curve(FILMS[spot.follow.film].map(([at, ...pose]) => [at, pose.length ? flat(...pose) : own])));
  }
  return made.get(spot);
}

export function shakeAt(from, since) {
  const away = Math.hypot(...from.map((v, k) => v - HIT_POINT[k]));
  const after = since - away / SOUND;
  if (after <= 0 || after >= 0.6) return [0, 0];
  const much = Math.min(0.016, 1.6 / away) * Math.exp(-after / 0.14) * (1 - ease(0.4, 0.6, after)) * ease(0, 0.03, after);
  return [much * Math.sin(after * 61), much * 0.6 * Math.sin(after * 47)];
}

export function shotAt(spot, since) {
  const { film, jets = 0 } = spot.follow;
  const pose = film ? pathOf(spot)(since) : flat(spot.from, spot.to, spot.fov ?? 58);
  const from = pose.slice(0, 3);
  return {
    from,
    to: pose.slice(3, 6),
    fov: pose[6],
    tilt: (jets * ease(0.2, 1.8, since) * (1 - ease(14, 34, since)) * Math.PI) / 180,
    shake: shakeAt(from, since),
  };
}
