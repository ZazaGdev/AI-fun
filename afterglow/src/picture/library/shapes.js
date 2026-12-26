import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

// A flat shape given by its corners, drawn out by `depth`. For `kit.put`.
export function prism(corners, depth) {
  const out = new Vector3(...depth);
  const front = corners.map((each) => new Vector3(...each).add(out));
  const back = corners.map((each) => new Vector3(...each));
  const middle = [...front, ...back].reduce((sum, each) => sum.add(each), new Vector3()).divideScalar(corners.length * 2);
  const positions = [];
  const normals = [];
  const triangle = (a, b, c) => {
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const outward = normal.dot(a.clone().add(b).add(c).divideScalar(3).sub(middle)) > 0;
    if (!outward) normal.negate();
    for (const p of outward ? [a, b, c] : [a, c, b]) {
      positions.push(p.x, p.y, p.z);
      normals.push(normal.x, normal.y, normal.z);
    }
  };
  for (let i = 1; i + 1 < corners.length; i++) {
    triangle(front[0], front[i], front[i + 1]);
    triangle(back[0], back[i], back[i + 1]);
  }
  corners.forEach((_, i) => {
    const j = (i + 1) % corners.length;
    triangle(back[i], back[j], front[j]);
    triangle(back[i], front[j], front[i]);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  return geometry;
}
