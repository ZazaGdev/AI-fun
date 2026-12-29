import { PARTS, CABLE_STUBS, hoseBoxes, partOf, worldBoxes } from '../build/parts.js';
import { bent } from '../build/runs.js';
import { HOSES } from '../build/sizes.js';
import { CABLE_DRAW, TALL } from './paths.js';

export const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
export const smooth = (from, to, v) => {
  const t = clamp((v - from) / (to - from));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export const layout = { tall: false };
export const isTall = (aspect) => aspect < 0.8;

export function ownOffset(part, share) {
  const more = layout.tall && TALL.by[part.id] ? [{ ...TALL, by: TALL.by[part.id] }] : [];
  return [...part.path, ...more].reduce((at, { by, from, to }) => {
    const k = smooth(from, to, share);
    return [at[0] + by[0] * k, at[1] + by[1] * k, at[2] + by[2] * k];
  }, [0, 0, 0]);
}

export const offsetOf = (part, share) => (part.parent ? add(offsetOf(partOf(part.parent), share), ownOffset(part, share)) : ownOffset(part, share));

export const placeOf = (part, share) => add(part.home, offsetOf(part, share));

const block = partOf('pump-block');
// The hoses hang in the radiator's frame, so only the block's way against it bends them.
export const hoseShift = (share) => ownOffset(block, share);
export const hoseCurve = (index, shift) => bent(HOSES[index], shift);

export const cableDrawn = (share) => smooth(CABLE_DRAW.from, CABLE_DRAW.to, share);

// Where every part claims room at this moment. The cables count only at home and as stubs: between the two they are
// a shorter and shorter piece of what was checked at home.
export function boxesAt(share) {
  const shift = hoseShift(share);
  const moving = shift.some((v) => Math.abs(v) > 0.01);
  return PARTS.filter((p) => p.boxes.length).map((part) => {
    const at = placeOf(part, share);
    if (part.id === 'hoses' && moving) return { part, boxes: worldBoxes({ boxes: hoseBoxes(HOSES.map((_, i) => hoseCurve(i, shift)), shift[0]) }, at) };
    if (part.id === 'cables') {
      if (share <= CABLE_DRAW.from) return { part, boxes: worldBoxes(part, at) };
      return { part, boxes: share >= CABLE_DRAW.to ? worldBoxes({ boxes: CABLE_STUBS }, at) : [] };
    }
    return { part, boxes: worldBoxes(part, at) };
  });
}

export function driftOf(part, share, seconds) {
  if (part.parent) return [0, 0, 0];
  const far = Math.hypot(...ownOffset(part, share));
  const size = 1.8 * clamp(far / 150);
  if (!size) return [0, 0, 0];
  // The cables' stubs sit in the supply's sockets, so both follow one curve.
  const phase = PARTS.indexOf(part.id === 'cables' ? partOf('power-supply') : part) * 2.4;
  const turn = (seconds / 20) * Math.PI * 2;
  return [Math.sin(turn + phase) * size * 0.5, Math.sin(2 * turn + phase * 1.7) * size, Math.cos(turn + phase * 0.6) * size * 0.5];
}
