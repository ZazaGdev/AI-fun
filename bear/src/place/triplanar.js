import { normalWorldGeometry, normalize, positionWorld, texture, vec2, vec3 } from 'three/tsl';

// Laid on from three sides, so that the grain keeps its size where a scan's own layout would stretch it.
export function fromThreeSides(colors, normals, metres, strength = 1) {
  const w0 = normalWorldGeometry.abs().pow(4);
  const w = w0.div(w0.x.add(w0.y).add(w0.z));
  const p = positionWorld.div(metres);
  const uvs = [vec2(p.z, p.y), vec2(p.x, p.z), vec2(p.x, p.y)];
  const color = texture(colors, uvs[0]).rgb.mul(w.x).add(texture(colors, uvs[1]).rgb.mul(w.y)).add(texture(colors, uvs[2]).rgb.mul(w.z));
  const [a, b, c] = uvs.map((at) => texture(normals, at).xy.mul(2).sub(1));
  const push = vec3(0, a.y, a.x).mul(w.x).add(vec3(b.x, 0, b.y).mul(w.y)).add(vec3(c.x, c.y, 0).mul(w.z));
  return { color, normal: normalize(normalWorldGeometry.add(push.mul(strength))) };
}
