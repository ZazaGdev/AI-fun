import { PLAYER } from '../sim/feel.js';
import { add, clear, length, minus, viewBasis } from '../sim/geometry.js';

export const WARN = { within: 1, most: 6, near: 2, fades: 14 };

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function missOf(bullet, x, z, boxes) {
  const [dx, , dz] = bullet.dir;
  const flat = dx * dx + dz * dz;
  if (flat === 0) return null;
  const along = ((x - bullet.at[0]) * dx + (z - bullet.at[2]) * dz) / flat;
  if (along <= 0) return null;
  const nearest = add(bullet.at, bullet.dir, along);
  const above = Math.max(0, -nearest[1], nearest[1] - PLAYER.height);
  const miss = Math.hypot(nearest[0] - x, above, nearest[2] - z);
  return miss <= WARN.within && clear(bullet.at, nearest, boxes) ? miss : null;
}

export function warningsOf(fight, { x, z, eye = PLAYER.eye, yaw, pitch, fov, aspect }) {
  const { forward, right, up } = viewBasis(yaw, pitch);
  const ahead = viewBasis(yaw, 0).forward;
  const half = Math.tan((fov * Math.PI) / 360);
  const marks = [];
  for (const bullet of fight.bullets) {
    if (bullet.by === 'player' || missOf(bullet, x, z, fight.boxes) === null) continue;
    const to = minus(bullet.at, [x, eye, z]);
    const depth = dot(to, forward);
    if (depth > 0 && Math.abs(dot(to, right)) < depth * half * aspect && Math.abs(dot(to, up)) < depth * half) continue;
    const turn = Math.atan2(dot(to, right), dot(to, ahead));
    const strength = Math.min(1, Math.max(0.25, 1 - (length(to) - WARN.near) / WARN.fades));
    marks.push({ id: bullet.id, x: Math.sin(turn), y: Math.cos(turn), strength });
  }
  return marks.sort((a, b) => b.strength - a.strength).slice(0, WARN.most);
}
