export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => {
  const long = length(a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};

export function viewBasis(yaw, pitch) {
  const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  return { forward: [-sy * cp, sp, -cy * cp], right: [cy, 0, -sy], up: [sy * sp, cp, cy * sp] };
}

export function anglesTo(from, to) {
  const [x, y, z] = minus(to, from);
  return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) };
}

export function segmentBox(p0, p1, box, grow = 0) {
  let enter = 0;
  let leave = 1;
  for (let axis = 0; axis < 3; axis++) {
    const least = box.min[axis] - grow;
    const most = box.max[axis] + grow;
    const way = p1[axis] - p0[axis];
    if (way === 0) {
      if (p0[axis] < least || p0[axis] > most) return null;
      continue;
    }
    const a = (least - p0[axis]) / way;
    const b = (most - p0[axis]) / way;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return null;
  }
  return enter;
}

function faceOf(point, box, grow) {
  let best = null;
  for (let axis = 0; axis < 3; axis++) {
    for (const [at, way] of [[box.min[axis] - grow, -1], [box.max[axis] + grow, 1]]) {
      const off = Math.abs(point[axis] - at);
      if (!best || off < best.off) best = { off, axis, way };
    }
  }
  const normal = [0, 0, 0];
  normal[best.axis] = best.way;
  return normal;
}

// A box that moved by `shift` during the step is met as if it had stood still and the way had run against it, so that nothing slips through.
export function hitBoxes(p0, p1, boxes, grow = 0) {
  let best = null;
  for (const box of boxes) {
    const from = box.shift ? add(p0, box.shift) : p0;
    const t = segmentBox(from, p1, box, grow);
    if (t !== null && (best === null || t < best.t)) best = { t, box, from };
  }
  if (!best) return null;
  const inBox = add(best.from, minus(p1, best.from), best.t);
  const normal = best.t > 0 ? faceOf(inBox, best.box, grow) : unit(minus(p0, p1));
  return { t: best.t, box: best.box, normal };
}

export const clear = (p0, p1, boxes) => boxes.every((box) => segmentBox(p0, p1, box) === null);

function entry(a, b, c) {
  if (a === 0) return null;
  const under = b * b - a * c;
  return under < 0 ? null : (-b - Math.sqrt(under)) / a;
}

// The capsule stands on the floor and moves in a straight line during the step, so in its own frame the bullet's way is still straight.
export function sweptCapsule(p0, p1, c0, c1, radius, height) {
  const [ox, oy, oz] = [p0[0] - c0[0], p0[1], p0[2] - c0[1]];
  const [dx, dy, dz] = [p1[0] - c1[0] - ox, p1[1] - oy, p1[2] - c1[1] - oz];
  const low = radius;
  const high = height - radius;
  const nearest = Math.min(high, Math.max(low, oy));
  if (ox * ox + (oy - nearest) ** 2 + oz * oz <= radius * radius) return 0;
  let best = null;
  const take = (t) => {
    if (t !== null && t >= 0 && t <= 1 && (best === null || t < best)) best = t;
  };
  const side = entry(dx * dx + dz * dz, ox * dx + oz * dz, ox * ox + oz * oz - radius * radius);
  if (side !== null && oy + dy * side >= low && oy + dy * side <= high) take(side);
  for (const y of [low, high]) take(entry(dx * dx + dy * dy + dz * dz, ox * dx + (oy - y) * dy + oz * dz, ox * ox + (oy - y) ** 2 + oz * oz - radius * radius));
  return best;
}
