const DEGREES = 180 / Math.PI;

export const distanceTo = (p) => Math.hypot(p[0], p[1], p[2]);

export const lookAt = (p) => ({ yaw: Math.atan2(p[0], -p[2]), pitch: Math.atan2(p[1], Math.hypot(p[0], p[2])) });

export function angleBetween(a, b) {
  const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (distanceTo(a) * distanceTo(b));
  return Math.acos(Math.min(1, Math.max(-1, cos))) * DEGREES;
}

export const viewDirection = (yaw, pitch) => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

export function inSight(things, yaw, pitch, cone, reach) {
  const view = viewDirection(yaw, pitch);
  let best = null;
  let nearest = cone;
  for (const thing of things) {
    if (distanceTo(thing.place) > reach) continue;
    const angle = angleBetween(view, thing.place);
    if (angle <= nearest) {
      best = thing;
      nearest = angle;
    }
  }
  return best;
}
