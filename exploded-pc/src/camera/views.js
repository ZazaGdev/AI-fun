import { partOf } from '../build/parts.js';
import { layout, placeOf, smooth } from '../motion/apart.js';

// In units of the scene (100 mm). The eye stands at `away` from the point it looks at: `turn` from the front (+x)
// towards the glass side (+z), `rise` above the level.
export function eye(at, turn, rise, away, fov) {
  const [a, b] = [(turn * Math.PI) / 180, (rise * Math.PI) / 180];
  return { from: [at[0] + away * Math.cos(b) * Math.cos(a), at[1] + away * Math.sin(b), at[2] + away * Math.cos(b) * Math.sin(a)], to: at, fov };
}

const near = (id, shift, turn, rise, [home, open], fov) => (share) => {
  const spread = smooth(0.3, 0.75, share);
  const at = placeOf(partOf(id), share).map((v, k) => (v + shift[k] * spread) / 100);
  return eye(at, turn, rise, home + (open - home) * spread, fov);
};
const fixed = (at, turn, rise, away, fov) => () => eye(at, turn, rise, away, fov);

const CLOSED = [0, -0.16, 0, 42, 11, 15.2, 26];
const APART = [-0.6, 0.15, 1.9, 47, 15, 29.5, 28];
// From the wide picture's angle, but further off, the top edge throws the rim lamp straight into the eye.
export const TALL_CLOSED = [46, 8];
const TALL_APART = [0, -0.35, 1.5, 70, 10, 22.5, 28];
const apart = () => (layout.tall ? TALL_APART : APART);
// The page opens on this view and the slider is used from it, so it has to give the parts room as they leave.
const giving = (share) => {
  const k = smooth(0.01, 0.24, share);
  const home = layout.tall ? [...CLOSED.slice(0, 3), ...TALL_CLOSED, ...CLOSED.slice(5)] : CLOSED;
  const [x, y, z, turn, rise, away, fov] = home.map((v, i) => v + (apart()[i] - v) * k);
  return eye([x, y, z], turn, rise, away, fov);
};

export const VIEWS = {
  closed: giving,
  side: fixed([0, -0.08, 0], 86, 13, 15, 26),
  apart: () => eye(apart().slice(0, 3), ...apart().slice(3)),
  card: near('graphics-card', [0, -10, 0], 66, 13, [7.4, 12], 26),
  block: near('pump-block', [0, 0, -40], 14, 9, [4.6, 9], 26),
  fan: near('rear-fan', [50, 0, 0], 66, 12, [4.4, 7.2], 26),
  back: fixed([-1, 0, 0], 160, 14, 14, 28),
};
export const KEYS = Object.keys(VIEWS);

export const SNUG = 0.92;

export function framed({ from, to, fov, up }, aspect, wide = 1.25) {
  const more = Math.max(1, wide / aspect);
  return { from: from.map((v, k) => to[k] + (v - to[k]) * more), to, fov, up };
}

export function viewAt(name, share, aspect) {
  if (!VIEWS[name]) throw new Error(`No view is called "${name}": use ${KEYS.join(', ')}, or { from, to, fov }.`);
  const open = layout.tall && ['closed', 'apart'].includes(name) ? 1.05 : 1.25;
  const wide = name === 'closed' ? SNUG + (open - SNUG) * smooth(0, 0.3, share) : open;
  return framed(VIEWS[name](share), aspect, wide);
}
