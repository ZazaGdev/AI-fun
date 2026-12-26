import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { createRandom } from '../sim/random.js';

const EPSILON = 1e-7;

function facesOf(geometry) {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = source.attributes.position;
  const faces = [];
  for (let i = 0; i < position.count; i += 3) {
    const points = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, i + k));
    const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0]));
    if (normal.length() < 1e-9) continue;
    faces.push({ points, inner: false });
  }
  return faces;
}

function clip(faces, normal, offset) {
  const kept = [];
  const cut = [];
  let removed = false;
  for (const { points, inner } of faces) {
    const made = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const da = normal.dot(a) - offset;
      const db = normal.dot(b) - offset;
      if (da <= EPSILON) made.push(a);
      else removed = true;
      if ((da < -EPSILON && db > EPSILON) || (da > EPSILON && db < -EPSILON)) {
        const point = a.clone().lerp(b, da / (da - db));
        made.push(point);
        cut.push(point);
      } else if (Math.abs(da) <= EPSILON) cut.push(a);
    }
    if (made.length >= 3) kept.push({ points: made, inner });
  }
  if (!removed || cut.length < 3) return kept;
  const centre = cut.reduce((sum, p) => sum.add(p), new Vector3()).multiplyScalar(1 / cut.length);
  const u = new Vector3().crossVectors(normal, Math.abs(normal.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).normalize();
  const w = new Vector3().crossVectors(normal, u);
  const angle = (p) => Math.atan2(p.clone().sub(centre).dot(w), p.clone().sub(centre).dot(u));
  const ring = cut.map((p) => [p, angle(p)]).sort((a, b) => a[1] - b[1]).map(([p]) => p);
  const cap = ring.filter((p, i) => p.distanceTo(ring[(i + 1) % ring.length]) > 1e-5);
  if (cap.length >= 3) kept.push({ points: cap, inner: true });
  return kept;
}

function volumeAndCentre(faces) {
  let volume = 0;
  const centre = new Vector3();
  for (const { points } of faces) {
    for (let i = 1; i + 1 < points.length; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]];
      const part = a.dot(new Vector3().crossVectors(b, c)) / 6;
      volume += part;
      centre.addScaledVector(a.clone().add(b).add(c), part / 4);
    }
  }
  return { volume, centre: centre.multiplyScalar(1 / (volume || 1)) };
}

const inside = (faces, p) => faces.every(({ points }) => {
  const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0]));
  return normal.dot(p.clone().sub(points[0])) <= 0;
});

export function fracture(geometry, count, seed) {
  const random = createRandom(seed);
  const whole = facesOf(geometry);
  const least = new Vector3(Infinity, Infinity, Infinity);
  const most = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const { points } of whole) for (const p of points) {
    least.min(p);
    most.max(p);
  }
  const seeds = [];
  for (let tries = 0; seeds.length < count && tries < 4000; tries++) {
    const p = new Vector3(...[0, 1, 2].map((axis) => least.getComponent(axis) + random() * (most.getComponent(axis) - least.getComponent(axis))));
    const apart = (most.distanceTo(least) * 0.55) / Math.cbrt(count) * (tries < 2000 ? 1 : 0.4);
    if (inside(whole, p) && seeds.every((other) => other.distanceTo(p) > apart * 0.6)) seeds.push(p);
  }

  return seeds.map((own, i) => {
    let faces = whole;
    seeds.forEach((other, j) => {
      if (i === j) return;
      const normal = other.clone().sub(own).normalize();
      faces = clip(faces, normal, normal.dot(own.clone().add(other).multiplyScalar(0.5)));
    });
    const { volume, centre } = volumeAndCentre(faces);
    const positions = [];
    const inner = [];
    let radius = Infinity;
    for (const face of faces) {
      for (let k = 1; k + 1 < face.points.length; k++) {
        for (const p of [face.points[0], face.points[k], face.points[k + 1]]) {
          positions.push(p.x - centre.x, p.y - centre.y, p.z - centre.z);
          inner.push(face.inner);
        }
      }
      const normal = face.points[1].clone().sub(face.points[0]).cross(face.points[2].clone().sub(face.points[0]));
      if (normal.length() > 1e-6) radius = Math.min(radius, Math.abs(normal.normalize().dot(face.points[0].clone().sub(centre))));
    }
    const made = new BufferGeometry();
    made.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    made.computeVertexNormals();
    return { geometry: made, inner, centre, volume, radius: Math.min(0.05, Math.max(0.012, radius)) };
  }).filter((shard) => shard.volume > 1e-7);
}
