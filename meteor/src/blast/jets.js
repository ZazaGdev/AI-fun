import { HIT_POINT } from '../event/script.js';

export const JETS = 72;
export const LUMPS = 48;
export const FEEDS_FOR = 3;
const GRAVITY = 9.81;

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createJets(seed = 5474) {
  const random = seeded(seed);
  const between = (from, to) => from + (to - from) * random();
  // Bundles and gaps: an even fan looks like a firework and not like torn earth.
  const bundles = Array.from({ length: 11 }, () => between(0, Math.PI * 2));
  return Array.from({ length: JETS }, (_, k) => {
    const large = k % 12 === 0;
    const angle = random() < 0.62 ? bundles[Math.floor(random() * bundles.length)] + between(-0.16, 0.16) : between(0, Math.PI * 2);
    const ring = between(6, 20);
    const steep = (between(35, 75) * Math.PI) / 180;
    const speed = large ? between(65, 95) : between(30, 82);
    const out = Math.cos(steep) * speed;
    const size = large ? between(2.4, 3.1) : between(1, 2.1);
    return {
      from: [HIT_POINT[0] + Math.cos(angle) * ring, HIT_POINT[1] + 1, HIT_POINT[2] + Math.sin(angle) * ring],
      speed: [Math.cos(angle) * out, Math.sin(steep) * speed, Math.sin(angle) * out],
      drag: 0.75 / size + between(0, 0.1),
      radius: size,
      earth: large ? 3.4 : between(1.6, 3),
      heat: 0.05,
      knots: random() * 1000,
      feeds: large ? FEEDS_FOR : between(0.6, FEEDS_FOR),
    };
  });
}

// The mass between the jets: big slow hot clumps, which the fluid rolls up into the body and its head.
export function createLumps(seed = 61) {
  const random = seeded(seed);
  const between = (from, to) => from + (to - from) * random();
  return Array.from({ length: LUMPS }, () => {
    const angle = between(0, Math.PI * 2);
    const ring = between(0, 15);
    const steep = (between(40, 88) * Math.PI) / 180;
    const speed = between(14, 55);
    const out = Math.cos(steep) * speed;
    return {
      from: [HIT_POINT[0] + Math.cos(angle) * ring, HIT_POINT[1] + 2, HIT_POINT[2] + Math.sin(angle) * ring],
      speed: [Math.cos(angle) * out, Math.sin(steep) * speed, Math.sin(angle) * out],
      drag: between(0.35, 0.8),
      radius: between(4, 8),
      earth: between(0.7, 2.4),
      heat: between(0.7, 1.5),
      knots: random() * 1000,
      feeds: between(0.5, 1.8),
    };
  });
}

export function jetAt({ from, speed, drag }, since) {
  const kept = Math.exp(-drag * since);
  const way = (1 - kept) / drag;
  const fall = GRAVITY / drag;
  return {
    at: [from[0] + speed[0] * way, from[1] + (speed[1] + fall) * way - fall * since, from[2] + speed[2] * way],
    speed: [speed[0] * kept, (speed[1] + fall) * kept - fall, speed[2] * kept],
  };
}

export function piecesBetween(jets, from, to, ground = HIT_POINT[1]) {
  const pieces = [];
  for (const jet of jets) {
    if (from >= jet.feeds) continue;
    const a = jetAt(jet, from);
    const b = jetAt(jet, to);
    if (b.at[1] < ground && b.speed[1] < 0) continue;
    // The tail thins toward the end of the feeding, or every jet would stop with a blunt cut.
    const left = Math.min(1, (jet.feeds - from) / (jet.feeds * 0.45));
    // Torn earth comes in knots: an even feed draws a smooth stick.
    const knot = 0.5 + 0.5 * Math.sin(jet.knots + from * 23) * Math.sin(jet.knots * 3.7 + from * 9.3);
    pieces.push({ a: a.at, b: b.at, speed: b.speed, radius: jet.radius * (0.55 + 0.45 * left) * (0.7 + 0.65 * knot), earth: jet.earth * (0.35 + 0.65 * left) * (0.45 + 1.1 * knot), heat: jet.heat });
  }
  return pieces;
}
