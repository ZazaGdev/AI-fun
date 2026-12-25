// 15 t of TNT, because only a quarter of the stone's energy goes into the air.
export const CHARGE = 15000;
export const AIR_PRESSURE = 101.3;
export const SOUND = 340;
const AIR_DENSITY = 1.2;
const NEAREST = 6;
const FARTHEST = 6000;

// Kinney and Graham, because it is fitted to explosions of this size and gives the pressures of the plan.
export function pressureAt(r) {
  const z = Math.max(r, 0.5) / Math.cbrt(1.8 * CHARGE);
  return (AIR_PRESSURE * 808 * (1 + (z / 4.5) ** 2)) / Math.sqrt((1 + (z / 0.048) ** 2) * (1 + (z / 0.32) ** 2) * (1 + (z / 1.35) ** 2));
}

export const speedAt = (p) => SOUND * Math.sqrt(1 + (6 * Math.max(0, p)) / (7 * AIR_PRESSURE));

// Integrated into a table once, because the speed depends on the pressure where the front is, which has no closed form.
const radii = [0, NEAREST];
const times = [0, NEAREST / speedAt(pressureAt(NEAREST))];
while (radii.at(-1) < FARTHEST) {
  const from = radii.at(-1);
  const to = from + Math.max(0.25, from * 0.01);
  radii.push(to);
  times.push(times.at(-1) + (to - from) / speedAt(pressureAt((from + to) / 2)));
}

function between(from, into, v) {
  if (v <= from[0]) return into[0];
  let [low, high] = [0, from.length - 1];
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (from[mid] <= v) low = mid;
    else high = mid;
  }
  return into[low] + ((into[high] - into[low]) * (v - from[low])) / (from[high] - from[low]);
}

export const arrivalAt = (r) => between(radii, times, r);
export const frontAt = (since) => (since <= 0 ? 0 : between(times, radii, since));

export function durationAt(r) {
  const z = Math.max(r, 1) / Math.cbrt(CHARGE);
  const ms = (980 * (1 + (z / 0.54) ** 10)) / ((1 + (z / 0.02) ** 3) * (1 + (z / 0.74) ** 6) * Math.sqrt(1 + (z / 6.9) ** 2));
  return (ms * Math.cbrt(CHARGE)) / 1000;
}

const SUCK_SHARE = 0.25;
const SUCK_LONG = 3;

export function overAt(r, since) {
  const after = since - arrivalAt(r);
  if (after < 0) return 0;
  const long = durationAt(r);
  const p = pressureAt(r);
  if (after < long) return p * (1 - after / long) * Math.exp((-1.5 * after) / long);
  const share = (after - long) / (SUCK_LONG * long);
  return share < 1 ? -SUCK_SHARE * p * Math.sin(Math.PI * share) ** 2 : 0;
}

export function windAt(r, since) {
  const p = overAt(r, since);
  const q = (2.5 * p * p) / (7 * AIR_PRESSURE + Math.abs(p));
  return Math.sign(p) * Math.sqrt((2000 * q) / AIR_DENSITY);
}
