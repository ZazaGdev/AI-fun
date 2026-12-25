import { add, firstBox, sweptCapsule } from './geometry.js';
import { BOXES } from './room.js';

export function createBullet(id, by, from, dir, speed, born) {
  return { id, by, from: [...from], at: [...from], dir: [...dir], speed, born };
}

export function advanceBullet(bullet, dt, targets = [], boxes = BOXES) {
  const next = add(bullet.at, bullet.dir, bullet.speed * dt);
  let t = firstBox(bullet.at, next, boxes);
  let target = null;
  for (const each of targets) {
    const hit = sweptCapsule(bullet.at, next, each.was, each.now, each.radius, each.height);
    if (hit !== null && (t === null || hit < t)) [t, target] = [hit, each];
  }
  if (t === null) {
    bullet.at = next;
    return null;
  }
  bullet.at = add(bullet.at, bullet.dir, bullet.speed * dt * t);
  return { at: [...bullet.at], target };
}
