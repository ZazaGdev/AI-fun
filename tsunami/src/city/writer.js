import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Sphere, Vector3 } from 'three/webgpu';

function growing(Type, width) {
  let data = new Type(4096 * width);
  let used = 0;
  return {
    get used() { return used; },
    push(...values) {
      if (used + values.length > data.length) {
        const more = new Type(data.length * 2);
        more.set(data);
        data = more;
      }
      for (const v of values) data[used++] = v;
    },
    get: () => data.slice(0, used),
    raw: () => data,
  };
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossed = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dotted = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (v) => {
  const size = Math.hypot(...v) || 1;
  return [v[0] / size, v[1] / size, v[2] / size];
};

export function createWriter({ extra = 0, instanced = false } = {}) {
  const [position, normal, look, piece, index, more] = [growing(Float32Array, 3), growing(Int8Array, 4), growing(Uint8Array, 4), growing(Uint32Array, 1), growing(Uint32Array, 3), growing(Float32Array, 4)];
  const pen = { piece: 0, middle: [0, 0, 0], color: [0.5, 0.5, 0.5], kind: 0, shade: 1, matrix: null };
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];

  const point = (p, n, shade = pen.shade, values = null) => {
    let [x, y, z] = p;
    let m = n;
    if (pen.matrix) {
      const v = new Vector3(x, y, z).applyMatrix4(pen.matrix);
      [x, y, z] = [v.x, v.y, v.z];
      m = new Vector3(...n).transformDirection(pen.matrix).toArray();
    }
    const at = position.used / 3;
    for (let k = 0; k < 3; k++) {
      const v = [x, y, z][k];
      if (v < low[k]) low[k] = v;
      if (v > high[k]) high[k] = v;
    }
    position.push(x - pen.middle[0], y - pen.middle[1], z - pen.middle[2]);
    normal.push(Math.round(m[0] * 127), Math.round(m[1] * 127), Math.round(m[2] * 127), Math.round(Math.min(1, shade) * 127));
    look.push(...pen.color.map((c) => Math.round(Math.sqrt(Math.min(1, Math.max(0, c))) * 255)), pen.kind);
    if (!instanced) piece.push(pen.piece);
    if (extra) more.push(...values);
    return at;
  };

  const writer = {
    pen, point,
    get corners() { return position.used / 3; },
    set(values) { Object.assign(pen, values); return writer; },
    triangle: (a, b, c) => index.push(a, b, c),
    quad(ring, out, shades = null, values = null) {
      const flip = dotted(crossed(minus(ring[1], ring[0]), minus(ring[2], ring[0])), out) < 0;
      const at = ring.map((p, i) => point(p, out, shades ? shades[i] : pen.shade, values?.[i]));
      if (flip) index.push(at[0], at[2], at[1], at[0], at[3], at[2]);
      else index.push(at[0], at[1], at[2], at[0], at[2], at[3]);
    },
    box([x0, y0, z0], [x1, y1, z1], faces = 'xXyYzZ') {
      for (const face of faces) {
        const axis = 'xyz'.indexOf(face.toLowerCase());
        const top = face !== face.toLowerCase();
        const [a, b] = [0, 1, 2].filter((k) => k !== axis);
        const lo = [x0, y0, z0];
        const hi = [x1, y1, z1];
        const ring = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => {
          const p = [0, 0, 0];
          p[axis] = (top ? hi : lo)[axis];
          p[a] = (s ? hi : lo)[a];
          p[b] = (t ? hi : lo)[b];
          return p;
        });
        const out = [0, 0, 0];
        out[axis] = top ? 1 : -1;
        writer.quad(ring, out);
      }
    },
    tube(points, radius, sides = 6, { closed = false, capped = false } = {}) {
      const rings = points.map((p, i) => {
        const along = unit(minus(points[closed ? (i + 1) % points.length : Math.min(points.length - 1, i + 1)], points[closed ? (i + points.length - 1) % points.length : Math.max(0, i - 1)]));
        const a = unit(crossed(along, Math.abs(along[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
        const b = crossed(along, a);
        const r = Array.isArray(radius) ? radius[i] : radius;
        return Array.from({ length: sides + 1 }, (_, k) => {
          const t = (k / sides) * Math.PI * 2;
          const n = [0, 1, 2].map((c) => a[c] * Math.cos(t) + b[c] * Math.sin(t));
          return point([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n);
        });
      });
      const last = closed ? rings.length : rings.length - 1;
      for (let i = 0; i < last; i++) {
        const [p, q] = [rings[i], rings[(i + 1) % rings.length]];
        for (let k = 0; k < sides; k++) index.push(p[k], p[k + 1], q[k], q[k], p[k + 1], q[k + 1]);
      }
      if (capped) for (const [i, sign] of [[0, -1], [points.length - 1, 1]]) {
        const n = unit(minus(points[i ? i : 1], points[i ? i - 1 : 0])).map((v) => v * sign);
        const r = Array.isArray(radius) ? radius[i] : radius;
        const a = unit(crossed(n, Math.abs(n[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
        const b = crossed(n, a);
        const ring = Array.from({ length: sides }, (_, k) => {
          const t = (k / sides) * Math.PI * 2;
          return point([0, 1, 2].map((c) => points[i][c] + (a[c] * Math.cos(t) + b[c] * Math.sin(t)) * r), n);
        });
        for (let k = 1; k < sides - 1; k++) index.push(ring[0], ring[k], ring[k + 1]);
      }
    },
    lathe(at, profile, sides = 12, squash = 1) {
      const rows = profile.map(([r, y], i) => {
        const same = (j) => profile[j] && Math.hypot(profile[j][0] - r, profile[j][1] - y) < 1e-5;
        const a = profile[i > 0 && !same(i - 1) ? i - 1 : i];
        const b = profile[i < profile.length - 1 && !same(i + 1) ? i + 1 : i];
        const [dr, dy] = [b[0] - a[0], b[1] - a[1]];
        const size = Math.hypot(dr, dy) || 1;
        return Array.from({ length: sides + 1 }, (_, k) => {
          const t = (k / sides) * Math.PI * 2;
          return point([at[0] + Math.cos(t) * r, at[1] + y, at[2] + Math.sin(t) * r * squash], unit([Math.cos(t) * dy / size, -dr / size, (Math.sin(t) * dy) / size]));
        });
      });
      for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < sides; k++) index.push(rows[i][k], rows[i + 1][k], rows[i][k + 1], rows[i][k + 1], rows[i + 1][k], rows[i + 1][k + 1]);
    },
    sheet(at, across, along, { both = false, shade = null, values = null } = {}) {
      const e = 1e-3;
      for (const side of both ? [1, -1] : [1]) {
        const first = position.used / 3;
        for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) {
          const [s, t] = [i / across, j / along];
          const across1 = (row) => crossed(minus(at(s, Math.min(1, t + e)), at(s, Math.max(0, t - e))), minus(at(Math.min(1, s + e), row), at(Math.max(0, s - e), row)));
          let n = across1(t);
          // At a pole all columns meet in one point and give no direction, which would show as a black spot.
          if (Math.hypot(...n) < 1e-9) n = across1(t < 0.5 ? t + 0.02 : t - 0.02);
          n = unit(n).map((v) => v * side);
          point(at(s, t), n, shade ? shade(s, t) : pen.shade, values?.(s, t));
        }
        for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
          const a = first + j * (across + 1) + i;
          const [b, c, d] = [a + 1, a + across + 1, a + across + 2];
          if (side > 0) index.push(a, c, b, b, c, d);
          else index.push(a, b, c, b, d, c);
        }
      }
    },
    geometry() {
      const made = instanced ? new InstancedBufferGeometry() : new BufferGeometry();
      made.setAttribute('position', new BufferAttribute(position.get(), 3));
      made.setAttribute('normal', new BufferAttribute(normal.get(), 4, true));
      made.setAttribute('look', new BufferAttribute(look.get(), 4, true));
      if (extra) made.setAttribute('extra', new BufferAttribute(more.get(), extra));
      if (!instanced) made.setAttribute('piece', new BufferAttribute(piece.get(), 1));
      made.setIndex(new BufferAttribute(index.get(), 1));
      const middle = new Vector3((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2);
      made.boundingSphere = new Sphere(middle, middle.distanceTo(new Vector3(...high)));
      return made;
    },
  };
  return writer;
}

export const pieceList = (ids) => new InstancedBufferAttribute(new Uint32Array(ids.length || 1), 1);
