import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Sphere, Vector3 } from 'three/webgpu';

function growing(Type, width) {
  const buffer = { data: new Type(4096 * width), used: 0 };
  buffer.room = (count) => {
    if (buffer.used + count <= buffer.data.length) return buffer.data;
    const more = new Type(Math.max(buffer.data.length * 2, buffer.used + count));
    more.set(buffer.data);
    buffer.data = more;
    return more;
  };
  buffer.get = () => buffer.data.slice(0, buffer.used);
  return buffer;
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossed = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (v) => {
  const size = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / size, v[1] / size, v[2] / size];
};

const toByte = (v) => Math.round(Math.sqrt(v > 1 ? 1 : v > 0 ? v : 0) * 255);

export function createWriter({ extra = 0, instanced = false } = {}) {
  const [position, normal, look, piece, index, more] = [growing(Float32Array, 3), growing(Int8Array, 4), growing(Uint8Array, 4), growing(Uint32Array, 1), growing(Uint32Array, 3), growing(Float32Array, 4)];
  const pen = { piece: 0, middle: [0, 0, 0], color: [0.5, 0.5, 0.5], kind: 0, shade: 1, matrix: null };
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const moved = new Vector3();
  const turned = new Vector3();
  const matrix = new Matrix4();
  // Kept per colour array, because a square root for every corner of a town was a large share of its loading time.
  let painted = null;
  let paint = [0, 0, 0];

  // Written element by element, because spreading into a rest parameter for every corner made loading slow.
  const point = (p, n, shade = pen.shade, values = null) => {
    let x = p[0];
    let y = p[1];
    let z = p[2];
    let nx = n[0];
    let ny = n[1];
    let nz = n[2];
    if (pen.matrix) {
      matrix.copy(pen.matrix);
      moved.set(x, y, z).applyMatrix4(matrix);
      turned.set(nx, ny, nz).transformDirection(matrix);
      x = moved.x;
      y = moved.y;
      z = moved.z;
      nx = turned.x;
      ny = turned.y;
      nz = turned.z;
    }
    const at = position.used / 3;
    if (x < low[0]) low[0] = x;
    if (y < low[1]) low[1] = y;
    if (z < low[2]) low[2] = z;
    if (x > high[0]) high[0] = x;
    if (y > high[1]) high[1] = y;
    if (z > high[2]) high[2] = z;

    const places = position.room(3);
    places[position.used++] = x - pen.middle[0];
    places[position.used++] = y - pen.middle[1];
    places[position.used++] = z - pen.middle[2];
    const normals = normal.room(4);
    normals[normal.used++] = Math.round(nx * 127);
    normals[normal.used++] = Math.round(ny * 127);
    normals[normal.used++] = Math.round(nz * 127);
    normals[normal.used++] = Math.round((shade < 1 ? shade : 1) * 127);
    if (painted !== pen.color) {
      painted = pen.color;
      paint = [toByte(painted[0]), toByte(painted[1]), toByte(painted[2])];
    }
    const looks = look.room(4);
    looks[look.used++] = paint[0];
    looks[look.used++] = paint[1];
    looks[look.used++] = paint[2];
    looks[look.used++] = pen.kind;
    if (!instanced) piece.room(1)[piece.used++] = pen.piece;
    if (extra) {
      if (!values) throw new Error(`This writer keeps ${extra} extra values for each corner: draw with quad, sheet or point and pass them, because tube and lathe cannot.`);
      const rest = more.room(extra);
      for (let k = 0; k < extra; k++) rest[more.used++] = values[k];
    }
    return at;
  };

  const triangle = (a, b, c) => {
    const list = index.room(3);
    list[index.used++] = a;
    list[index.used++] = b;
    list[index.used++] = c;
  };

  const writer = {
    pen, point, triangle,
    raw: { position, normal, look, piece, index },
    get corners() { return position.used / 3; },
    set(values) { Object.assign(pen, values); return writer; },
    quad(ring, out, shades = null, values = null) {
      const [o, a, b] = ring;
      const ax = a[0] - o[0];
      const ay = a[1] - o[1];
      const az = a[2] - o[2];
      const bx = b[0] - o[0];
      const by = b[1] - o[1];
      const bz = b[2] - o[2];
      const flip = (ay * bz - az * by) * out[0] + (az * bx - ax * bz) * out[1] + (ax * by - ay * bx) * out[2] < 0;
      const first = position.used / 3;
      for (let i = 0; i < ring.length; i++) point(ring[i], out, shades ? shades[i] : pen.shade, values?.[i]);
      for (let k = 1; k < ring.length - 1; k++) triangle(first, first + (flip ? k + 1 : k), first + (flip ? k : k + 1));
    },
    box([x0, y0, z0], [x1, y1, z1], faces = 'xXyYzZ') {
      for (let i = 0; i < faces.length; i++) {
        const face = faces[i];
        if (face === 'x') writer.quad([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]);
        else if (face === 'X') writer.quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]);
        else if (face === 'y') writer.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
        else if (face === 'Y') writer.quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
        else if (face === 'z') writer.quad([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
        else writer.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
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
          const [c, s] = [Math.cos(t), Math.sin(t)];
          const n = [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
          return point([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n);
        });
      });
      const last = closed ? rings.length : rings.length - 1;
      for (let i = 0; i < last; i++) {
        const [p, q] = [rings[i], rings[(i + 1) % rings.length]];
        for (let k = 0; k < sides; k++) {
          triangle(p[k], p[k + 1], q[k]);
          triangle(q[k], p[k + 1], q[k + 1]);
        }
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
        for (let k = 1; k < sides - 1; k++) triangle(ring[0], ring[k], ring[k + 1]);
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
      for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < sides; k++) {
        triangle(rows[i][k], rows[i + 1][k], rows[i][k + 1]);
        triangle(rows[i][k + 1], rows[i + 1][k], rows[i + 1][k + 1]);
      }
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
          if (Math.hypot(n[0], n[1], n[2]) < 1e-9) n = across1(t < 0.5 ? t + 0.02 : t - 0.02);
          n = unit(n);
          point(at(s, t), side > 0 ? n : [-n[0], -n[1], -n[2]], shade ? shade(s, t) : pen.shade, values?.(s, t));
        }
        for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
          const a = first + j * (across + 1) + i;
          const [b, c, d] = [a + 1, a + across + 1, a + across + 2];
          if (side > 0) {
            triangle(a, c, b);
            triangle(b, c, d);
          } else {
            triangle(a, b, c);
            triangle(b, d, c);
          }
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
