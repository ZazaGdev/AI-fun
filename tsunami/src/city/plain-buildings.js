import { BufferAttribute, BufferGeometry, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, float, floor, fract, max, mix, normalGeometry, normalize, positionWorld, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3 } from 'three/tsl';
import { WALL_X, WALL_TOP } from '../ground/height.js';
import { CONCRETE, MUD_COLOR, PLASTER, blend, broken, soak } from '../materials/library.js';
import { gridUv } from '../materials/ground-material.js';
import { FLOOR } from './layout.js';

const PAINTS = [[0.86, 0.8, 0.68], [0.8, 0.72, 0.58], [0.72, 0.74, 0.74], [0.85, 0.83, 0.78], [0.66, 0.5, 0.4], [0.62, 0.68, 0.66], [0.9, 0.87, 0.8]];

function collect() {
  const [position, normal, wall, paint, index] = [[], [], [], [], []];
  const quad = (corners, n, along, color, seed) => {
    const first = position.length / 3;
    corners.forEach((c, k) => {
      position.push(...c);
      normal.push(...n);
      wall.push(along[k][0], along[k][1], along[k][2], seed);
      paint.push(...color);
    });
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const box = (b, y0, y1, color, windows) => {
    const h = y1 - y0;
    const sides = [
      [[b.x0, b.z0], [b.x0, b.z1], [-1, 0, 0]], [[b.x0, b.z1], [b.x1, b.z1], [0, 0, 1]], [[b.x1, b.z1], [b.x1, b.z0], [1, 0, 0]], [[b.x1, b.z0], [b.x0, b.z0], [0, 0, -1]],
    ];
    for (const [a, c, n] of sides) {
      const size = Math.hypot(c[0] - a[0], c[1] - a[1]);
      quad([[a[0], y0 - 0.6, a[1]], [c[0], y0 - 0.6, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]], n, [[0, -0.6, size], [size, -0.6, size], [size, h, size], [0, h, size]], [...color, windows], b.tint);
    }
    quad([[b.x0, y1, b.z0], [b.x0, y1, b.z1], [b.x1, y1, b.z1], [b.x1, y1, b.z0]], [0, 1, 0], [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], [0.42, 0.41, 0.39, 0], b.tint);
  };
  return { box, build(material) {
    const geometry = new BufferGeometry();
    const add = (name, data, size) => geometry.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    add('position', position, 3);
    add('normal', normal, 3);
    add('wall', wall, 4);
    add('paint', paint, 4);
    geometry.setIndex(index);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  } };
}

function createMaterial(library, dress, chop) {
  const material = new MeshStandardNodeMaterial();
  const p = positionWorld;
  const n = normalGeometry;
  const wall = varying(attribute('wall', 'vec4'));
  const paint = varying(attribute('paint', 'vec4'));
  const upright = step(abs(n.y), 0.5);
  const flat = mix(p.xz, vec2(mix(p.x, p.z, abs(n.x)), p.y), upright).toVar();
  const patchy = texture(chop, flat.div(17)).r.mul(0.5).add(0.5).saturate().toVar();
  const plaster = broken(library, PLASTER, flat, 2.4, patchy);
  plaster.color = plaster.color.mul(paint.rgb).mul(mix(0.75, 1.1, patchy));
  const concrete = library.layer(CONCRETE, flat, 2.6);
  const surface = blend(concrete, plaster, step(0.5, paint.w));

  const bay = wall.z.div(floor(wall.z.div(3.1)).max(1));
  const cell = vec2(fract(wall.x.div(bay)).sub(0.5).mul(bay), fract(wall.y.div(FLOOR)).mul(FLOOR));
  const ground = step(wall.y, FLOOR);
  const window = step(abs(cell.x), mix(0.62, 1.05, ground)).mul(step(mix(0.95, 0.12, ground), cell.y)).mul(step(cell.y, 2.35)).mul(step(1.5, paint.w)).mul(upright).toVar();
  const frame = window.mul(float(1).sub(step(abs(abs(cell.x).sub(0.02)), mix(0.55, 0.98, ground)).mul(step(mix(1.02, 0.2, ground), cell.y)).mul(step(cell.y, 2.28))));
  const slab = step(cell.y, 0.22).mul(step(FLOOR, wall.y)).mul(step(1.5, paint.w)).mul(upright);
  surface.color = mix(surface.color, concrete.color.mul(0.9), slab);
  surface.color = mix(surface.color, vec3(0.018, 0.022, 0.026), window.mul(float(1).sub(frame)));
  surface.color = mix(surface.color, vec3(0.5), frame);

  const marks = texture(dress.marks, gridUv(p.xz.add(n.xz.mul(0.9))), 0).toVar();
  const across = mix(p.x, p.z, abs(n.x));
  const streaks = texture(chop, vec2(across.div(2.3), p.y.div(60))).r.mul(0.5).add(0.5).saturate().toVar();
  const ragged = texture(chop, vec2(across.div(19), 0.31)).a.mul(0.3).add(texture(chop, flat.div(4)).a.mul(0.09)).toVar();
  const under = marks.x.sub(p.y).sub(ragged).toVar();
  const line = max(smoothstep(-0.03, 0.05, under), smoothstep(-0.75, 0.1, under).mul(smoothstep(0.62, 0.8, streaks)).mul(0.7)).mul(step(-10, marks.x)).toVar();
  const wet = line.mul(smoothstep(0.35, 0.95, marks.y)).toVar();
  const rim = smoothstep(0.28, 0, abs(under.sub(0.1)));
  const lower = smoothstep(0, 2.2, under);
  const dirt = line.mul(mix(0.3, 0.62, patchy).add(rim.mul(0.25)).add(lower.mul(0.2))).mul(mix(1, streaks.mul(0.6).add(0.6), 0.7)).saturate().toVar();
  const color = mix(surface.color, MUD_COLOR.mul(mix(2.6, 1.9, wet)), dirt.mul(float(1).sub(window.mul(0.5))));
  material.colorNode = soak(color, wet).mul(mix(1, surface.ao, 0.7));
  material.roughnessNode = mix(mix(surface.rough, 0.07, window.mul(float(1).sub(frame)).mul(float(1).sub(dirt))), 0.2, wet.mul(0.8));
  const slope = surface.slope.mul(float(1).sub(window));
  const side = vec3(abs(n.z), 0, abs(n.x));
  material.normalNode = transformNormalToView(normalize(n.add(mix(vec3(slope.x, 0, slope.y), side.mul(slope.x).add(vec3(0, slope.y, 0)), upright).mul(0.8))));
  return material;
}

export function createPlainBuildings(buildings, library, dress, chop) {
  const parts = collect();
  for (const b of buildings) parts.box(b, b.ground, b.ground + b.height, PAINTS[Math.floor(b.tint * PAINTS.length)], 2);
  const wall = (x0, x1, y0, y1) => parts.box({ x0, x1, z0: -900, z1: 900, tint: 0.5 }, y0, y1, [1, 1, 1], 0);
  wall(WALL_X - 0.02, WALL_X + 0.36, 0.9, WALL_TOP + 0.02);
  wall(WALL_X - 0.09, WALL_X + 0.42, WALL_TOP + 0.02, WALL_TOP + 0.16);
  return parts.build(createMaterial(library, dress, chop));
}
