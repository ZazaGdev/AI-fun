export const WIND = [0.93, 0.37];
export const GUST_SPEED = 3;

// Written over a set of operations, because flags on the processor and blades on the card must get the same wind.
// Sums of sines and no hashed noise, because a hash gives other numbers in 32 bit than in 64.
export function windShape({ add, sub, mul, sin }, x, z, t) {
  const along = sub(add(mul(x, WIND[0]), mul(z, WIND[1])), mul(t, GUST_SPEED));
  const across = sub(mul(z, WIND[0]), mul(x, WIND[1]));
  const front = add(mul(along, 1.15), mul(sin(mul(across, 0.83)), 1.6));
  const swell = add(mul(along, 0.41), add(mul(across, 0.57), 1.7));
  const small = add(mul(along, 2.9), mul(sin(add(mul(across, 1.9), 0.6)), 1.2));
  const raw = add(0.5, add(mul(sin(front), 0.27), add(mul(sin(swell), 0.17), mul(sin(small), 0.06))));
  const gust = mul(raw, raw);
  const strength = add(0.05, mul(gust, 0.42));
  const veer = mul(sin(add(mul(t, 0.17), add(mul(x, 0.21), mul(z, 0.13)))), 0.28);
  return {
    x: mul(sub(WIND[0], mul(veer, WIND[1])), strength),
    z: mul(add(WIND[1], mul(veer, WIND[0])), strength),
    gust,
  };
}

const NUMBERS = { add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, sin: Math.sin };

export const windAt = (x, z, now) => windShape(NUMBERS, x, z, now);
