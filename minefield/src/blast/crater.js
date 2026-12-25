import { add, div, max, min, mul, sin, sqrt, sub } from 'three/tsl';

export const CRATER = { radius: 0.35, depth: 0.14, rim: 0.04, rays: 0.8, grows: 0.12 };
// Beyond this nothing of a crater is left, and the card need not work one out.
export const FAR = 0.95;
export const EMPTIED = -0.012;

export const scaleOf = (strength) => 0.85 + 0.15 * strength;

const NUMBERS = { add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b, sin: Math.sin, sqrt: Math.sqrt, max: Math.max, min: Math.min };
const NODES = { add, sub, mul, div, sin, sqrt, max, min };

export const phaseOf = ({ add, mul }, x, z) => add(mul(x, 17.3), mul(z, 29.1));

// Written over a set of operations, because the soil on the card and what lies on it, worked out on the processor, must
// meet. Sums of sines and no hashed noise, because a hash gives other numbers in 32 bit than in 64.
export function craterShape(ops, dx, dz, phase) {
  const { add, sub, mul, div, sin, sqrt, max, min } = ops;
  const unit = (v) => max(0, min(1, v));
  const r = sqrt(add(add(mul(dx, dx), mul(dz, dz)), 0.000001));
  const cx = div(dx, r);
  const cz = div(dz, r);
  const around = (a, b, shift) => sin(add(add(mul(cx, a), mul(cz, b)), mul(phase, shift)));
  const uneven = add(add(mul(around(2.3, 1.1, 1), 0.5), mul(around(1.3, -3.7, 2.1), 0.35)), mul(around(5.9, 4.3, 3.7), 0.15));
  const rr = mul(r, add(1, mul(uneven, 0.13)));
  const grit = mul(
    sin(add(add(mul(dx, 61), mul(phase, 5)), mul(sin(mul(dz, 43)), 1.4))),
    sin(add(add(mul(dz, 57), mul(phase, 3)), mul(sin(mul(dx, 39)), 1.4))),
  );

  const inner = mul(rr, 1 / 0.31);
  const bowl = max(0, sub(1, mul(inner, inner)));
  const hole = mul(bowl, sqrt(bowl));

  const fromRim = mul(sub(rr, 0.35), 1 / 0.125);
  const ridge = max(0, sub(1, mul(fromRim, fromRim)));
  const heaped = add(0.75, mul(mul(around(7.1, 3.3, 1.7), around(-2.9, 8.7, 1)), 0.55));
  const rim = mul(mul(ridge, ridge), heaped);

  const wide = mul(sub(rr, 0.38), 1 / 0.24);
  const thrownRing = max(0, sub(1, mul(wide, wide)));
  const lumps = mul(add(mul(max(0, grit), 0.014), mul(grit, 0.003)), add(thrownRing, mul(bowl, 0.6)));

  const torn = mul(
    sin(add(add(mul(dx, 143), mul(dz, 31)), mul(phase, 7))),
    sin(add(sub(mul(dz, 131), mul(dx, 47)), mul(phase, 11))),
  );
  const height = add(add(add(mul(hole, -CRATER.depth), mul(rim, add(CRATER.rim, mul(min(0, grit), 0.032)))), lumps), mul(torn, mul(add(thrownRing, hole), 0.0055)));
  const scorch = unit(add(mul(sub(0.36, rr), 1 / 0.11), mul(grit, 0.55)));
  const spoke = mul(sin(add(add(mul(cx, 9), mul(cz, 4)), add(mul(phase, 2), sin(mul(cz, 5))))), sin(add(sub(mul(cz, 11), mul(cx, 3)), mul(phase, 4))));
  const reach = unit(mul(sub(CRATER.rays, rr), 1 / 0.45));
  const past = unit(mul(sub(rr, 0.24), 1 / 0.1));
  const thrown = mul(mul(unit(add(mul(max(0, spoke), 2.4), mul(ridge, 0.55))), mul(reach, past)), unit(add(0.8, mul(grit, 0.9))));
  return { height, scorch, rim: unit(mul(ridge, heaped)), thrown };
}

export const craterNodes = (dx, dz, phase) => craterShape(NODES, dx, dz, phase);
export const craterNumbers = (dx, dz, phase) => craterShape(NUMBERS, dx, dz, phase);
export const phaseNodes = (x, z) => phaseOf(NODES, x, z);

export const grownAt = (at, now) => Math.min(1, Math.max(0, (now - at) / CRATER.grows));

export function craterAt(x, z, blasts, now, grown = grownAt) {
  let height = 0;
  for (const blast of blasts) {
    const dx = x - blast.x;
    const dz = z - blast.z;
    if (dx * dx + dz * dz >= FAR * FAR || now <= blast.at) continue;
    const scale = scaleOf(blast.strength);
    height += craterNumbers(dx / scale, dz / scale, phaseOf(NUMBERS, blast.x, blast.z)).height * scale * grown(blast.at, now);
  }
  return height;
}
