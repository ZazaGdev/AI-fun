import { CatmullRomCurve3, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

export const curve = (points) => new CatmullRomCurve3(points.map((p) => new Vector3(...p)), false, 'centripetal');

export function boxesAlong(points, half, trim = (box) => box) {
  const course = curve(points);
  const pieces = Math.ceil(course.getLength() / 12);
  return Array.from({ length: pieces }, (_, k) => {
    const at = [0, 0.25, 0.5, 0.75, 1].map((s) => course.getPointAt((k + s) / pieces).toArray());
    const lo = [0, 1, 2].map((i) => Math.min(...at.map((p) => p[i])));
    const hi = [0, 1, 2].map((i) => Math.max(...at.map((p) => p[i])));
    const [rx, ry, rz] = typeof half === 'function' ? half((k + 0.5) / pieces) : half;
    return trim([lo[0] - rx, lo[1] - ry, lo[2] - rz, hi[0] + rx, hi[1] + ry, hi[2] + rz]);
  });
}

const BENDS = 48;
const smooth = (t) => {
  const s = Math.min(1, Math.max(0, t));
  return s * s * s * (s * (s * 6 - 15) + 10);
};
const long = (points) => points.reduce((sum, p, i) => (i ? sum + p.distanceTo(points[i - 1]) : 0), 0);

// A real hose does not stretch: when one end moves, the middle has to swing out or in until the length is as before.
export function bent(points, shift) {
  if (shift.every((v) => Math.abs(v) < 0.01)) return points;
  const base = curve(points).getSpacedPoints(BENDS);
  const move = new Vector3(...shift);
  const moved = base.map((p, i) => p.clone().addScaledVector(move, 1 - smooth((i / BENDS - 0.06) / 0.88)));
  const [a, b] = [moved[5], moved[BENDS - 5]];
  const line = moved.map((_, i) => a.clone().lerp(b, (i - 5) / (BENDS - 10)));
  const wide = (k) => moved.map((p, i) => {
    const m = Math.sin(Math.PI * Math.min(1, Math.max(0, (i - 5) / (BENDS - 10))));
    return p.clone().addScaledVector(p.clone().sub(line[i]), (k - 1) * m);
  });
  const want = long(base);
  let [low, high] = [0, 3];
  for (let n = 0; n < 24; n++) {
    const k = (low + high) / 2;
    if (long(wide(k)) > want) high = k;
    else low = k;
  }
  return wide((low + high) / 2).map((p) => p.toArray());
}

export function clipOf(courses) {
  const [p, q] = courses.map((points) => curve(points).getSpacedPoints(200).reduce((best, at) => (Math.abs(at.x - 40) < Math.abs(best.x - 40) ? at : best)));
  const d = q.clone().sub(p);
  return { at: p.clone().add(q).multiplyScalar(0.5).toArray(), lean: [Math.atan2(-d.x, d.y), Math.atan2(d.z, Math.hypot(d.x, d.y))], long: d.length() + 14 };
}

// The plug at the supply takes the wires one above the other, so a ribbon lying across the case turns on its way there.
export const sideAt = (spread, share) => new Vector3(...spread).lerp(new Vector3(0, 1, 0), MathUtils.smoothstep(share, 0.82, 0.97)).normalize();

function frameAt(middle, spread, share) {
  const along = middle.getTangentAt(share);
  const side = sideAt(spread, share);
  side.addScaledVector(along, -side.dot(along)).normalize();
  return new Matrix4().makeBasis(along, side, along.clone().cross(side));
}

export function plugAt({ course, spread }, share) {
  const middle = curve(course);
  const turn = frameAt(middle, spread, share).multiply(frameAt(middle, spread, 0).transpose());
  const quaternion = new Quaternion().setFromRotationMatrix(turn);
  const position = middle.getPointAt(share).sub(middle.getPointAt(0).applyQuaternion(quaternion));
  return { position: position.toArray(), quaternion };
}

export const stubShare = ({ course }, stub) => 1 - stub / curve(course).getLength();

export function without(rect, holes) {
  return holes.reduce((left, [a, b, c, d]) => left.flatMap(([x0, y0, x1, y1]) => {
    if (a >= x1 || c <= x0 || b >= y1 || d <= y0) return [[x0, y0, x1, y1]];
    return [
      [x0, y0, a, y1], [c, y0, x1, y1],
      [Math.max(x0, a), y0, Math.min(x1, c), b], [Math.max(x0, a), d, Math.min(x1, c), y1],
    ].filter(([p, q, r, s]) => r > p && s > q);
  }), [rect]);
}
