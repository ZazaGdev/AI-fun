const PLAYER = [
  [0, [1.0, 1.0, 1.0]],
  [0.035, [0.45, 1.0, 0.72]],
  [0.3, [0.05, 0.75, 0.62]],
  [1.1, [0.03, 0.25, 1.0]],
  [3.0, [0.05, 0.05, 0.75]],
];

const BOT = [
  [0, [1.0, 0.96, 0.86]],
  [0.04, [1.0, 0.68, 0.16]],
  [0.35, [1.0, 0.42, 0.05]],
  [1.0, [0.6, 0.2, 0.8]],
  [2.6, [0.22, 0.06, 0.85]],
];

export const HALF_LIFE = 1.1;

export function colourAt(by, age) {
  const stops = by === 'player' ? PLAYER : BOT;
  const next = stops.findIndex(([at]) => at > age);
  if (next === 0) return [...stops[0][1]];
  if (next < 0) return [...stops[stops.length - 1][1]];
  const [a, from] = stops[next - 1];
  const [b, to] = stops[next];
  const k = (age - a) / (b - a);
  return [0, 1, 2].map((i) => from[i] + (to[i] - from[i]) * k);
}

export const brightness = (age) => 2 ** (-Math.max(0, age) / HALF_LIFE);

export const EMBER = [1.0, 0.55, 0.12];
export const EMBER_HOT = [1.0, 0.85, 0.55];
