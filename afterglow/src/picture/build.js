import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, LatheGeometry, Matrix3, Matrix4, Mesh, Quaternion, Vector2, Vector3,
} from 'three';

const kept = new Map();
export function colourOf(hex) {
  if (!kept.has(hex)) kept.set(hex, new Color(hex));
  return kept.get(hex);
}

// A box with cut edges: 44 triangles, and its normals run across each cut, so that it shades as if rounded.
export function chamferBox(width, height, depth, bevel) {
  const half = [width / 2, height / 2, depth / 2];
  const r = Math.max(0, Math.min(bevel, half[0] * 0.9, half[1] * 0.9, half[2] * 0.9));
  const positions = [];
  const normals = [];
  const point = (axis, signs) => ({
    p: signs.map((s, i) => s * (i === axis ? half[i] : half[i] - r)),
    n: signs.map((s, i) => (i === axis ? s : 0)),
  });
  const triangle = (a, b, c) => {
    const u = [0, 1, 2].map((i) => b.p[i] - a.p[i]);
    const v = [0, 1, 2].map((i) => c.p[i] - a.p[i]);
    const out = (u[1] * v[2] - u[2] * v[1]) * (a.p[0] + b.p[0] + c.p[0])
      + (u[2] * v[0] - u[0] * v[2]) * (a.p[1] + b.p[1] + c.p[1])
      + (u[0] * v[1] - u[1] * v[0]) * (a.p[2] + b.p[2] + c.p[2]);
    for (const each of out < 0 ? [a, c, b] : [a, b, c]) {
      positions.push(...each.p);
      normals.push(...each.n);
    }
  };
  const quad = (a, b, c, d) => {
    triangle(a, b, c);
    triangle(a, c, d);
  };
  const signs = (axis, a, b, c) => {
    const made = [0, 0, 0];
    made[axis] = a;
    made[(axis + 1) % 3] = b;
    made[(axis + 2) % 3] = c;
    return made;
  };
  for (let axis = 0; axis < 3; axis++) {
    for (const s of [-1, 1]) {
      quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => point(axis, signs(axis, s, u, v))));
    }
  }
  if (r > 0) {
    for (let axis = 0; axis < 3; axis++) {
      const next = (axis + 1) % 3;
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        const ends = [-1, 1].map((c) => signs(axis, a, b, c));
        quad(point(axis, ends[0]), point(axis, ends[1]), point(next, ends[1]), point(next, ends[0]));
      }
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) triangle(point(0, [a, b, c]), point(1, [a, b, c]), point(2, [a, b, c]));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  return geometry;
}

const matrix = new Matrix4();
const normalMatrix = new Matrix3();
const at = new Vector3();
const quaternion = new Quaternion();
const euler = new Euler();
const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);

// Collects parts by material and merges each material into one mesh, which keeps the draw calls few.
export function createKit() {
  const buckets = new Map();

  const bucket = (key) => {
    if (!buckets.has(key)) buckets.set(key, { positions: [], normals: [], colours: [] });
    return buckets.get(key);
  };

  function push(key, geometry, hex, transform) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    const { positions, normals, colours } = bucket(key);
    const position = source.attributes.position;
    const normal = source.attributes.normal;
    // No colour given: the geometry brings one for each corner.
    const own = hex === null ? source.attributes.color : null;
    const colour = own ? null : colourOf(hex);
    normalMatrix.getNormalMatrix(transform);
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i).applyMatrix4(transform);
      positions.push(at.x, at.y, at.z);
      at.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
      normals.push(at.x, at.y, at.z);
      if (own) colours.push(own.getX(i), own.getY(i), own.getZ(i));
      else colours.push(colour.r, colour.g, colour.b);
    }
  }

  const kit = {
    put(key, geometry, hex, { position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } = {}) {
      matrix.compose(new Vector3(...position), quaternion.setFromEuler(euler.set(...rotation)), new Vector3(...scale));
      push(key, geometry, hex, matrix);
    },
    box(key, x0, x1, y0, y1, z0, z1, hex, bevel = 0.015) {
      matrix.makeTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      push(key, chamferBox(x1 - x0, y1 - y0, z1 - z0, bevel), hex, matrix);
    },
    slab(key, [x, y, z], [w, h, d], hex, rotation = [0, 0, 0], bevel = 0.01) {
      kit.put(key, chamferBox(w, h, d, bevel), hex, { position: [x, y, z], rotation });
    },
    rod(key, from, to, radius, hex, sides = 8) {
      const a = new Vector3(...from);
      const b = new Vector3(...to);
      const way = b.clone().sub(a);
      const long = way.length();
      matrix.compose(a.add(b).multiplyScalar(0.5), quaternion.setFromUnitVectors(UP, way.normalize()), ONE);
      push(key, new CylinderGeometry(radius, radius, long, sides), hex, matrix);
    },
    turned(key, x, z, profile, hex, sides = 16) {
      matrix.makeTranslation(x, 0, z);
      push(key, new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), sides), hex, matrix);
    },
    geometry(key) {
      const { positions, normals, colours } = bucket(key);
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
      geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
      geometry.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
      return geometry;
    },
    keys: () => [...buckets.keys()],
    meshes(materials, { casts = true, receives = true } = {}) {
      return kit.keys().map((key) => {
        const material = materials[key];
        if (!material) throw new Error(`There is no material "${key}". Add it in src/picture/materials.js.`);
        const mesh = new Mesh(kit.geometry(key), material);
        mesh.castShadow = casts && !material.transparent && !material.userData.noShadow;
        mesh.receiveShadow = receives;
        mesh.name = key;
        mesh.matrixAutoUpdate = false;
        return mesh;
      });
    },
  };
  return kit;
}
