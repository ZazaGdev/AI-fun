import { BULLET_RANGE } from './feel.js';
import { add, hitBoxes, length, minus, sweptCapsule } from './geometry.js';

export function createBullet(id, by, from, dir, speed, born) {
  return { id, by, from: [...from], at: [...from], dir: [...dir], speed, born };
}

export function advanceBullet(bullet, dt, targets, boxes) {
  const next = add(bullet.at, bullet.dir, bullet.speed * dt);
  const wall = hitBoxes(bullet.at, next, boxes);
  let t = wall?.t ?? null;
  let target = null;
  for (const each of targets) {
    const hit = sweptCapsule(bullet.at, next, each.was, each.now, each.radius, each.height);
    if (hit !== null && (t === null || hit < t)) [t, target] = [hit, each];
  }
  if (t === null) {
    bullet.at = next;
    return length(minus(next, bullet.from)) > BULLET_RANGE ? { at: [...next], target: null, box: null, normal: null } : null;
  }
  bullet.at = add(bullet.at, bullet.dir, bullet.speed * dt * t);
  return { at: [...bullet.at], target, box: target ? null : wall.box, normal: target ? null : wall.normal };
}
