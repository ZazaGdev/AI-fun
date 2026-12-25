import { BufferAttribute, BufferGeometry, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraViewMatrix, float, int, luminance, mix,normalWorldGeometry, normalize, positionWorld, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { CRUMB, MUD } from '../materials/library.js';
import { CELL, COLUMNS, HALF, PIT, ROWS } from './layout.js';
import { dampAt, soilHeight } from './soil-height.js';
import { poseNode } from './sod-pose.js';
import { hovered } from './sods.js';

const POINTS = 704;

async function grid(tick) {
  const span = 2 * (PIT + 0.015);
  const step = span / (POINTS - 1);
  const positions = new Float32Array(POINTS * POINTS * 3);
  const heights = new Float32Array(POINTS * POINTS);
  for (let j = 0; j < POINTS; j++) {
    const z = -span / 2 + j * step;
    for (let i = 0; i < POINTS; i++) {
      const x = -span / 2 + i * step;
      const k = j * POINTS + i;
      heights[k] = soilHeight(x, z);
      positions[k * 3] = x;
      positions[k * 3 + 1] = heights[k];
      positions[k * 3 + 2] = z;
    }
    if (j % 100 === 99) await tick(j / POINTS);
  }
  const normals = new Float32Array(POINTS * POINTS * 3);
  const shade = new Float32Array(POINTS * POINTS * 2);
  const at = (i, j) => heights[Math.min(POINTS - 1, Math.max(0, j)) * POINTS + Math.min(POINTS - 1, Math.max(0, i))];
  for (let j = 0; j < POINTS; j++) {
    for (let i = 0; i < POINTS; i++) {
      const k = j * POINTS + i;
      const nx = at(i - 1, j) - at(i + 1, j);
      const nz = at(i, j - 1) - at(i, j + 1);
      const ny = 2 * step;
      const length = Math.hypot(nx, ny, nz);
      normals.set([nx / length, ny / length, nz / length], k * 3);
      const around = (at(i - 3, j) + at(i + 3, j) + at(i, j - 3) + at(i, j + 3)) / 4;
      shade[k * 2] = Math.min(1.1, Math.max(0.35, 1 + (heights[k] - around) * 95));
      shade[k * 2 + 1] = dampAt(positions[k * 3], positions[k * 3 + 2]);
    }
  }
  const indices = new Uint32Array((POINTS - 1) * (POINTS - 1) * 6);
  let n = 0;
  for (let j = 0; j < POINTS - 1; j++) {
    for (let i = 0; i < POINTS - 1; i++) {
      const a = j * POINTS + i;
      indices.set([a, a + POINTS, a + 1, a + 1, a + POINTS, a + POINTS + 1], n);
      n += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('aShade', new BufferAttribute(shade, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

// Reads the sods' own buffer, so that the cuts lighten at the moment a neighbour leaves and not a picture later.
function buried(poses) {
  const cell = positionWorld.xz.add(HALF).div(CELL);
  const column = cell.x.floor().clamp(0, COLUMNS - 1);
  const row = cell.y.floor().clamp(0, ROWS - 1);
  const inside = cell.sub(vec2(column, row));
  const open = (c, r) => poseNode(poses.now, int(r.clamp(0, ROWS - 1)).mul(COLUMNS).add(int(c.clamp(0, COLUMNS - 1)))).at.w;
  const own = open(column, row);
  const near = (there, distance) => mix(mix(float(0.42), float(1), there), float(1), smoothstep(0.02, 0.17, distance));
  const edged = near(open(column.sub(1), row), inside.x.mul(CELL))
    .mul(near(open(column.add(1), row), float(1).sub(inside.x).mul(CELL)))
    .mul(near(open(column, row.sub(1)), inside.y.mul(CELL)))
    .mul(near(open(column, row.add(1)), float(1).sub(inside.y).mul(CELL)));
  const square = row.mul(COLUMNS).add(column);
  const rim = inside.x.min(inside.x.oneMinus()).min(inside.y.min(inside.y.oneMinus())).mul(CELL);
  const lit = square.sub(hovered).abs().lessThan(0.5).select(smoothstep(0.09, 0.02, rim), float(0));
  return mix(float(0.42), edged, own).mul(float(1).sub(lit.mul(0.6)));
}

export async function createSoil(library, poses, tick) {
  const geometry = await grid(tick);
  const shade = varying(attribute('aShade', 'vec2'));
  // The height is added to the place, because a picture laid from above is drawn out to streaks on the steep sides of the ridges.
  const at = positionWorld.xz.add(positionWorld.y.mul(1.3));
  const turned = vec2(at.x.mul(0.8).sub(at.y.mul(0.6)), at.x.mul(0.6).add(at.y.mul(0.8)));
  const crumb = library.layer(CRUMB, at, 0.62);
  const mud = library.layer(MUD, turned.add(3.7), 0.83);
  const choose = smoothstep(0.02, 0.09, mud.color.g.sub(crumb.color.g.mul(0.5)).add(shade.y.mul(0.04)));
  const both = mix(crumb.color.mul(0.8), mud.color.mul(vec3(0.95, 0.86, 0.76)), choose.mul(0.55).add(0.25));
  const earth = mix(both, vec3(1.14, 0.96, 0.78).mul(luminance(both)), 0.5);
  const damp = shade.y;
  const tone = mix(float(1.02), float(0.46), damp);
  const color = earth.mul(tone);

  const slope = mix(crumb.slope, mud.slope, 0.45);
  const geo = normalWorldGeometry;
  const world = normalize(geo.add(vec3(slope.x, 0, slope.y.negate()).mul(0.95)));
  const covered = buried(poses);

  const material = new MeshStandardNodeMaterial();
  material.colorNode = color.mul(covered.mul(0.6).add(0.4));
  material.aoNode = covered.mul(shade.x.min(1)).mul(mix(crumb.ao, mud.ao, 0.45));
  material.normalNode = cameraViewMatrix.mul(vec4(world, 0)).xyz;
  material.roughnessNode = mix(float(0.97), float(0.68), damp.mul(damp));
  material.metalnessNode = float(0);

  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true });
  return { mesh };
}
