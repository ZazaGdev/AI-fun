import { Quaternion, Vector3 } from 'three';
import { SOD, THICK } from './layout.js';

const EXTENT = [SOD / 2, THICK / 2, SOD / 2];
const cross = new Vector3();
const apart = new Vector3();

export function box(position, quaternion) {
  const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((axis) => axis.applyQuaternion(quaternion));
  return { position: position.clone(), quaternion: new Quaternion().copy(quaternion), axes };
}

export const lowest = (one) => one.position.y - one.axes.reduce((sum, axis, i) => sum + Math.abs(axis.y) * EXTENT[i], 0);
export const highest = (one) => 2 * one.position.y - lowest(one);

export function corners(one) {
  const found = [];
  for (let k = 0; k < 8; k++) {
    const at = one.position.clone();
    for (let i = 0; i < 3; i++) at.addScaledVector(one.axes[i], (k >> i) & 1 ? EXTENT[i] : -EXTENT[i]);
    found.push(at);
  }
  return found;
}

export function overlap(a, b) {
  apart.subVectors(b.position, a.position);
  let least = Infinity;
  const along = (axis) => {
    let reach = -Math.abs(apart.dot(axis));
    for (let i = 0; i < 3; i++) reach += EXTENT[i] * (Math.abs(a.axes[i].dot(axis)) + Math.abs(b.axes[i].dot(axis)));
    least = Math.min(least, reach);
    return reach > 0;
  };
  for (const axis of a.axes) if (!along(axis)) return 0;
  for (const axis of b.axes) if (!along(axis)) return 0;
  for (const one of a.axes) {
    for (const other of b.axes) {
      cross.crossVectors(one, other);
      if (cross.lengthSq() > 1e-4 && !along(cross.normalize())) return 0;
    }
  }
  return least;
}
