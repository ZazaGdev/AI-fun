import { arrivalAt, pressureAt } from '../blast/blast.js';
import { HIT } from '../ground/height.js';
import { clamp, noise2, randomFrom, smooth } from '../ground/noise.js';

export const RINGS = ['heap', 'torn', 'stripped', 'cracked'];
const LEAST = [80, 32, 16];
const SHELTER = 0.8;
const HEAP_MOST = 2;
const CORNER_REACH = 2.6;

const near = (b) => [clamp(HIT.x, b.x0, b.x1), clamp(HIT.z, b.z0, b.z1)];
const offHit = ([x, z]) => Math.hypot(x - HIT.x, z - HIT.z);

function crosses([ax, az], [bx, bz], o) {
  let [into, out] = [0, 1];
  for (const [a, d, low, high] of [[ax, bx - ax, o.x0, o.x1], [az, bz - az, o.z0, o.z1]]) {
    if (Math.abs(d) < 1e-9) {
      if (a <= low || a >= high) return false;
      continue;
    }
    const [p, q] = [(low - a) / d, (high - a) / d];
    into = Math.max(into, Math.min(p, q));
    out = Math.min(out, Math.max(p, q));
  }
  return out > into;
}

const sheltered = (b, buildings) => buildings.some((o) => o !== b && o.ground + o.height > b.ground + b.height && crosses([HIT.x, HIT.z], near(b), o));

export function fateOf(b, buildings) {
  const pressure = pressureAt(offHit(near(b))) * (sheltered(b, buildings) ? SHELTER : 1);
  const light = b.family === 'timber' || b.family === 'kiosk';
  let step = LEAST.findIndex((p) => pressure > p);
  if (step < 0) step = LEAST.length;
  const ring = RINGS[light ? Math.max(0, step - 1) : step];
  const [mx, mz] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
  const span = Math.hypot(mx - HIT.x, mz - HIT.z) || 1;
  const away = [(mx - HIT.x) / span, (mz - HIT.z) / span];
  return { ring, arrival: arrivalAt(offHit(near(b))), away, standsTo: standing(b, ring, pressure, away) };
}

// A function of the place alone and not of the wall, so that whatever stands has its own foot under it.
function standing(b, ring, pressure, away) {
  if (ring !== 'heap' && ring !== 'torn') return () => b.height;
  const random = randomFrom(b.id * 131 + 7);
  const corners = [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].map((at) => ({ at, rise: 1 + random() * 2 }));
  const [w, d] = [b.x1 - b.x0, b.z1 - b.z0];
  const along = Math.abs(away[0]) * w + Math.abs(away[1]) * d;
  const [mx, mz] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
  const hard = clamp((pressure - LEAST[1]) / (LEAST[0] - LEAST[1]), 0, 1);
  const corner = (x, z) => Math.max(...corners.map(({ at, rise }) => rise * (1 - smooth(0.2, CORNER_REACH, Math.hypot(x - at[0], z - at[1])))));
  return (x, z) => {
    const broad = noise2(x / 5, z / 5, b.id);
    const fine = noise2(x / 0.7, z / 0.7, b.id + 977);
    if (ring === 'heap') return clamp(0.55 + 0.75 * broad + 0.35 * fine + 0.45 * corner(x, z), 0, Math.min(HEAP_MOST, b.height));
    const far = clamp(((x - mx) * away[0] + (z - mz) * away[1]) / along + 0.5, 0, 1);
    const slant = smooth(0, 1.05, far + 0.22 * broad) ** (0.85 + 0.75 * hard);
    const ragged = (0.8 * broad + 0.4 * fine) * (1 - 0.6 * far);
    return clamp(b.height * slant + ragged + corner(x, z) - 0.25, 0, b.height);
  };
}
