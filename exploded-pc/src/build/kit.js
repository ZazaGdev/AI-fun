import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CanvasTexture, CylinderGeometry, DataTexture, DoubleSide, Euler, ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, LinearFilter,
  LinearMipmapLinearFilter, Matrix4, Mesh, Path, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Shape, Vector2, Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const Z = new Vector3(0, 0, 1);

export const place = (geometry, { at = [0, 0, 0], turn, facing } = {}) => {
  const rotation = new Quaternion();
  if (turn) rotation.setFromEuler(new Euler(...turn));
  if (facing) rotation.setFromUnitVectors(Z, new Vector3(...facing).normalize());
  return geometry.applyMatrix4(new Matrix4().compose(new Vector3(...at), rotation, new Vector3(1, 1, 1)));
};

export const box = (w, h, d, r = 0.8) => {
  const radius = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
  return radius < 0.15 ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, radius);
};
export const boxAt = (a, b, c, d, e, f, r) => place(box(d - a, e - b, f - c, r), { at: [(a + d) / 2, (b + e) / 2, (c + f) / 2] });
export const cylinder = (radius, height, segments = 32) => new CylinderGeometry(radius, radius, height, segments).rotateX(Math.PI / 2);
export const plane = (w, h) => new PlaneGeometry(w, h);
export const lathe = (profile, segments = 48) => new LatheGeometry(profile.map(([r, z]) => new Vector2(r, z)), segments).rotateX(Math.PI / 2);

export function roundedPath(path, x0, y0, x1, y1, r) {
  path.moveTo(x0 + r, y0);
  path.lineTo(x1 - r, y0);
  path.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  path.lineTo(x1, y1 - r);
  path.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  path.lineTo(x0 + r, y1);
  path.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(x0, y0 + r);
  path.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
}
export const roundedShape = (x0, y0, x1, y1, r = 2) => roundedPath(new Shape(), x0, y0, x1, y1, r);
export const roundedHole = (x0, y0, x1, y1, r = 2) => roundedPath(new Path(), x0, y0, x1, y1, r);
export const circleHole = (x, y, r) => {
  const hole = new Path();
  hole.absarc(x, y, r, 0, Math.PI * 2, true);
  return hole;
};
export const polygon = (points, Kind = Shape) => {
  const shape = new Kind();
  points.forEach(([x, y], i) => shape[i ? 'lineTo' : 'moveTo'](x, y));
  shape.closePath();
  return shape;
};

export function extrude(shape, deep, bevel = 0.6, curveSegments = 10) {
  const geometry = new ExtrudeGeometry(shape, {
    depth: deep - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments,
  });
  return geometry.translate(0, 0, -deep / 2 + bevel);
}

// A flat strip along a line on a face, mitred at the corners; uv.y runs across it for the bright core of a light.
export function ribbon(points, width, normal) {
  const n = new Vector3(...normal);
  const line = points.map((p) => new Vector3(...p));
  const sides = line.slice(1).map((p, i) => n.clone().cross(p.clone().sub(line[i])).normalize());
  const edge = line.map((p, i) => {
    const a = sides[Math.max(0, i - 1)];
    const b = sides[Math.min(sides.length - 1, i)];
    const mitre = a.clone().add(b).normalize();
    const out = mitre.multiplyScalar(width / 2 / Math.max(0.4, mitre.dot(a)));
    return [p.clone().sub(out), p.clone().add(out)];
  });
  const position = [];
  const normals = [];
  const uv = [];
  const put = (p, u, v) => {
    position.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    uv.push(u, v);
  };
  for (let i = 0; i + 1 < line.length; i++) {
    const [a0, a1] = edge[i];
    const [b0, b1] = edge[i + 1];
    put(a0, 0, 0); put(b0, 1, 0); put(b1, 1, 1);
    put(a0, 0, 0); put(b1, 1, 1); put(a1, 0, 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return geometry;
}

const plain = (geometry) => {
  const own = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(own.attributes)) if (!['position', 'normal', 'uv'].includes(name)) own.deleteAttribute(name);
  own.clearGroups();
  return own;
};

function painted(geometry, [hex, rough, metal]) {
  const count = geometry.getAttribute('position').count;
  const colour = new Color(hex).toArray();
  const spread = (values) => {
    const all = new Float32Array(count * values.length);
    for (let i = 0; i < all.length; i++) all[i] = values[i % values.length];
    return new BufferAttribute(all, values.length);
  };
  geometry.setAttribute('paint', spread(colour));
  geometry.setAttribute('surface', spread([rough, metal]));
  return geometry;
}

// One mesh for each material of a part, so that the draws grow with the parts and not with the pieces.
// Plain painted looks share one material and so one mesh: their colour travels with the points.
export function batch(materials) {
  const buckets = new Map();
  const add = (look, geometry, where) => {
    if (!materials[look]) throw new Error(`No material is called "${look}": add it in src/look/materials.js.`);
    if (!buckets.has(look)) buckets.set(look, []);
    buckets.get(look).push(plain(where ? place(geometry, where) : geometry));
    return geometry;
  };
  return {
    add,
    screw(at, facing, radius = 3.2, look = 'screw') {
      add(look, lathe([[0, -1], [radius, -1], [radius, 0.6], [radius * 0.78, 1.5], [0, 1.6]], 20), { at, facing });
      for (const turn of [0.5, 0.5 + Math.PI / 2]) add('slot', box(radius * 1.1, radius * 0.24, 0.6, 0.1).rotateZ(turn).translate(0, 0, 1.5), { at, facing });
    },
    into(group = new Group()) {
      const put = (geometries, material, { cast = true, receive = true }) => {
        const mesh = new Mesh(mergeGeometries(geometries), material);
        mesh.castShadow = cast;
        mesh.receiveShadow = receive;
        group.add(mesh);
      };
      const coats = [];
      let casts = false;
      for (const [look, geometries] of buckets) {
        const { paint, cast = true } = materials[look].userData;
        if (paint) {
          coats.push(...geometries.map((g) => painted(g, paint)));
          casts ||= cast;
        } else put(geometries, materials[look], materials[look].userData);
      }
      if (coats.length) put(coats, materials.painted, { cast: casts });
      return group;
    },
  };
}

export function canvasTexture(wide, high, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = wide;
  canvas.height = high;
  draw(canvas.getContext('2d'), wide, high);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function textTexture(text, { size = 64, weight = 700, spacing = 1, style = 'normal' } = {}) {
  const font = `${style} ${weight} ${size}px Arial, Helvetica, sans-serif`;
  const ruler = document.createElement('canvas').getContext('2d');
  ruler.font = font;
  ruler.letterSpacing = `${spacing}px`;
  const wide = Math.ceil(ruler.measureText(text).width) + 8;
  const high = Math.ceil(size * 1.25);
  const texture = canvasTexture(wide, high, (pen) => {
    pen.font = font;
    pen.letterSpacing = `${spacing}px`;
    pen.textBaseline = 'middle';
    pen.fillStyle = '#fff';
    pen.fillText(text, 4, high / 2);
  });
  return { texture, ratio: wide / high };
}

// White where there is metal, clear and black in the holes: the mipmaps then darken what a far hole takes away
// while the alpha stays over the test, so the mesh turns into a darker sheet and does not shimmer.
export function holeTexture(cellWide, cellHigh, inHole, pixelsPerMm = 16) {
  const wide = 2 ** Math.round(Math.log2(cellWide * pixelsPerMm));
  const high = 2 ** Math.round(Math.log2(cellHigh * pixelsPerMm));
  const data = new Uint8Array(wide * high * 4);
  for (let j = 0; j < high; j++) {
    for (let i = 0; i < wide; i++) {
      let metal = 0;
      for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        if (!inHole(((i + dx) / wide) * cellWide, ((j + dy) / high) * cellHigh)) metal += 0.25;
      }
      data.fill(Math.round(metal * 255), (j * wide + i) * 4, (j * wide + i) * 4 + 4);
    }
  }
  const texture = new DataTexture(data, wide, high);
  Object.assign(texture, {
    wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true,
  });
  texture.repeat.set(1 / cellWide, 1 / cellHigh);
  return texture;
}

export const sheet = (w, h) => {
  const geometry = new PlaneGeometry(w, h);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  return geometry;
};

export { DoubleSide };
