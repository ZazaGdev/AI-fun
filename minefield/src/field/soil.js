import { BufferAttribute, BufferGeometry, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraViewMatrix, cross, dFdx, dFdy, float, int, luminance, mix, mx_noise_float, normalWorldGeometry, normalize, positionLocal, positionWorld, sign, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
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
      shade[k * 2] = Math.min(1.1, Math.max(0.45, 1 + (heights[k] - around) * 80));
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

// Laid from the three sides by the normal, because a picture laid only from above is drawn out to streaks on every slope.
export function earthAt(library, position, normal, damp) {
  const raw = normal.abs().pow(vec3(6, 3, 6));
  const weight = raw.div(raw.x.add(raw.y).add(raw.z));
  const planes = [
    { uv: position.zy, share: weight.x, u: vec3(0, 0, 1), v: vec3(0, -1, 0) },
    { uv: position.xz, share: weight.y, u: vec3(1, 0, 0), v: vec3(0, 0, -1) },
    { uv: position.xy, share: weight.z, u: vec3(1, 0, 0), v: vec3(0, -1, 0) },
  ];
  let color = vec3(0);
  let bump = vec3(0);
  let ao = float(0);
  for (const { uv, share, u, v } of planes) {
    const turned = vec2(uv.x.mul(0.8).sub(uv.y.mul(0.6)), uv.x.mul(0.6).add(uv.y.mul(0.8)));
    const crumb = library.layer(CRUMB, uv, 0.62);
    const mud = library.layer(MUD, turned.add(3.7), 0.83);
    const choose = smoothstep(0.02, 0.09, mud.color.g.sub(crumb.color.g.mul(0.5)).add(damp.mul(0.04)));
    color = color.add(mix(crumb.color.mul(0.8), mud.color.mul(vec3(0.95, 0.86, 0.76)), choose.mul(0.55).add(0.25)).mul(share));
    const slope = mix(crumb.slope, mud.slope, 0.45);
    bump = bump.add(u.mul(slope.x).add(v.mul(slope.y)).mul(share));
    ao = ao.add(mix(crumb.ao, mud.ao, 0.45).mul(share));
  }
  const earth = mix(color, vec3(1.14, 0.96, 0.78).mul(luminance(color)), 0.35);
  return { color: earth.mul(mix(float(0.8), float(0.38), damp)), bump, ao };
}

// Reads the sods' own buffer, so that the cuts lighten at the moment a neighbour leaves and not a picture later.
function buried(poses) {
  const cell = positionWorld.xz.add(HALF).div(CELL);
  const column = cell.x.floor().clamp(0, COLUMNS - 1);
  const row = cell.y.floor().clamp(0, ROWS - 1);
  const inside = cell.sub(vec2(column, row));
  const open = (c, r) => poseNode(poses.now, int(r.clamp(0, ROWS - 1)).mul(COLUMNS).add(int(c.clamp(0, COLUMNS - 1)))).at.w;
  const own = open(column, row);
  const near = (there, distance) => mix(mix(float(0.66), float(1), there), float(1), smoothstep(0.02, 0.17, distance));
  const edged = near(open(column.sub(1), row), inside.x.mul(CELL))
    .mul(near(open(column.add(1), row), float(1).sub(inside.x).mul(CELL)))
    .mul(near(open(column, row.sub(1)), inside.y.mul(CELL)))
    .mul(near(open(column, row.add(1)), float(1).sub(inside.y).mul(CELL)));
  const square = row.mul(COLUMNS).add(column);
  const rim = inside.x.min(inside.x.oneMinus()).min(inside.y.min(inside.y.oneMinus())).mul(CELL);
  const lit = square.sub(hovered).abs().lessThan(0.5).select(smoothstep(0.09, 0.02, rim), float(0));
  return mix(float(1), edged, own).mul(float(1).sub(lit.mul(0.6)));
}

// Loose earth stands up in a cut between two closed sods, because 10 cm down a 5 cm cut nothing can be seen but black.
function filling(poses) {
  const cell = positionLocal.xz.add(HALF).div(CELL);
  const column = cell.x.floor().clamp(0, COLUMNS - 1);
  const row = cell.y.floor().clamp(0, ROWS - 1);
  const inside = cell.sub(vec2(column, row));
  const open = (c, r) => poseNode(poses.now, int(r.clamp(0, ROWS - 1)).mul(COLUMNS).add(int(c.clamp(0, COLUMNS - 1)))).at.w.clamp(0, 1);
  const own = open(column, row).oneMinus();
  const near = (there, distance) => there.oneMinus().mul(smoothstep(0.07, 0.015, distance));
  return own.mul(
    near(open(column.sub(1), row), inside.x.mul(CELL))
      .max(near(open(column.add(1), row), float(1).sub(inside.x).mul(CELL)))
      .max(near(open(column, row.sub(1)), inside.y.mul(CELL)))
      .max(near(open(column, row.add(1)), float(1).sub(inside.y).mul(CELL))),
  );
}

export async function createSoil(library, poses, tick) {
  const geometry = await grid(tick);
  const shade = varying(attribute('aShade', 'vec2'));
  const fill = filling(poses);
  const filled = varying(fill);
  // The mesh's stored normals know nothing of the filling, so there the facets' own are taken.
  const faceted = normalize(cross(dFdx(positionWorld), dFdy(positionWorld)));
  const geo = normalize(mix(normalWorldGeometry, faceted.mul(sign(faceted.y)), filled.clamp(0, 1)));
  const earth = earthAt(library, positionWorld, geo, shade.y);
  const world = normalize(geo.add(earth.bump.mul(0.95)));
  const covered = buried(poses);

  const material = new MeshStandardNodeMaterial();
  const lumps = mx_noise_float(vec3(positionLocal.x.mul(28), 0, positionLocal.z.mul(28))).mul(0.4).add(mx_noise_float(vec3(positionLocal.x.mul(11), 3, positionLocal.z.mul(11))).mul(0.5)).add(1);
  material.positionNode = positionLocal.add(vec3(0, fill.mul(0.055).mul(lumps.clamp(0.4, 1.4)), 0));
  material.colorNode = mix(earth.color.mul(covered.mul(0.6).add(0.4)), earth.color.mul(vec3(1.0, 0.85, 0.72)), filled);
  material.aoNode = covered.mul(shade.x.min(1)).mul(earth.ao);
  material.normalNode = cameraViewMatrix.mul(vec4(world, 0)).xyz;
  material.roughnessNode = mix(float(0.97), float(0.72), shade.y.mul(shade.y));
  material.metalnessNode = float(0);

  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true });
  return { mesh };
}
