import { FORE_METRES, UPPER_METRES } from './paw-shape.js';

const SHOULDER_AT = { side: 0.2, up: -0.34, back: 0.22 };
// Out and well down, so that the forearm runs under the line of sight to the paw.
const POLE = { side: 1, up: -0.7, back: 0.4 };
export const MOST_STRETCH = 1.25;
// Never quite straight, or the elbow has no side to bend to.
const STRAIGHT = 0.985;
const FOLDED = 0.09;

// Turned with the view's yaw and not with the body, or a look down over one side would find the arm's cut end.
function beside(yaw, side, back) {
  return [side * Math.cos(yaw) + back * Math.sin(yaw), back * Math.cos(yaw) - side * Math.sin(yaw)];
}

export function restShoulder(paw, view) {
  const [sx, sz] = beside(view.yaw, (paw ? 1 : -1) * SHOULDER_AT.side, SHOULDER_AT.back);
  return [view.x + sx, view.y + SHOULDER_AT.up, view.z + sz];
}

export function armed(paw, view, state) {
  const sign = paw ? 1 : -1;
  const rest = restShoulder(paw, view);
  const to = state.wrist.map((v, i) => v - rest[i]);
  const wide = Math.hypot(...to);
  const along = to.map((v) => v / wide);
  // The shoulder gives way, because the wrist is where the gait put it and no bone may stretch by more than a quarter.
  const far = Math.max(FOLDED, Math.min(wide, (FORE_METRES + UPPER_METRES) * STRAIGHT * MOST_STRETCH));
  const shoulder = rest.map((v, i) => v + along[i] * (wide - far));
  const stretch = Math.max(1, far / ((FORE_METRES + UPPER_METRES) * STRAIGHT));
  const fore = FORE_METRES * stretch;
  const upper = UPPER_METRES * stretch;
  const first = (far * far + upper * upper - fore * fore) / (2 * far);
  const out = Math.sqrt(Math.max(0, upper * upper - first * first));
  const [px, pz] = beside(view.yaw, sign * POLE.side, POLE.back);
  const pole = [px, POLE.up, pz];
  const onLine = pole.reduce((sum, v, i) => sum + v * along[i], 0);
  const off = pole.map((v, i) => v - along[i] * onLine);
  const long = Math.hypot(...off) || 1;
  const elbow = shoulder.map((v, i) => v + along[i] * first + (off[i] / long) * out);
  return { ...state, shoulder, elbow };
}
