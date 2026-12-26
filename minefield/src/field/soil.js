import { BufferAttribute, BufferGeometry, Mesh, MeshPhysicalNodeMaterial, Vector4 } from 'three/webgpu';
import { Fn, If, Loop, attribute, cameraViewMatrix, cross, dFdx, dFdy, float, fwidth, int, luminance, max, mix, mx_noise_float, normalWorldGeometry, normalize, positionGeometry, positionWorld, sign, smoothstep, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { CRATER, FAR, craterNodes, phaseNodes } from '../blast/crater.js';
import { twinned } from '../blast/twin.js';
import { CRUMB, MUD } from '../materials/library.js';
import { clockNow, ownSpeed } from '../picture/frame.js';
import { CELL, COLUMNS, HALF, PIT, ROWS } from './layout.js';
import { groundAt, soilHeight } from './soil-height.js';
import { ringHere } from './rings.js';
import { poseNode } from './sod-pose.js';
import { hovered } from './sods.js';

const POINTS = 704;
const MOST_CRATERS = 10;
const THROWN_BACK = 0.92;
const EVEN = 0.012;

export const craters = uniformArray(Array.from({ length: MOST_CRATERS }, () => new Vector4()), 'vec4');
export const craterCount = uniform(0, 'int');
let listed = null;

// Only the mines that have gone off are counted, because at 0 the card skips all the work of craters.
export function setCraters(blasts, now) {
  if (blasts !== listed) {
    listed = blasts;
    blasts.slice(0, MOST_CRATERS).forEach(({ x, z, at, strength }, i) => craters.array[i].set(x, z, at, strength));
  }
  let gone = 0;
  while (gone < Math.min(MOST_CRATERS, blasts.length) && blasts[gone].at <= now) gone++;
  craterCount.value = gone;
}

export const cratersDrawn = () => craterCount.value;

export const craterHere = Fn(([xz, clock, since]) => {
  const sum = vec4(0).toVar();
  If(craterCount.greaterThan(0), () => {
    Loop({ start: int(0), end: craterCount, type: 'int', condition: '<' }, ({ i }) => {
      const one = craters.element(i);
      const dx = xz.x.sub(one.x);
      const dz = xz.y.sub(one.y);
      If(dx.mul(dx).add(dz.mul(dz)).lessThan(FAR * FAR).and(one.z.greaterThan(since)), () => {
        const scale = one.w.mul(0.15).add(0.85);
        const made = craterNodes(dx.div(scale), dz.div(scale), phaseNodes(one.x, one.y));
        const grown = clock.sub(one.z).div(CRATER.grows).clamp(0, 1);
        sum.assign(vec4(sum.x.add(made.height.mul(scale).mul(grown)), max(sum.y, made.scorch.mul(grown)), max(sum.z, made.rim.mul(grown)), max(sum.w, made.thrown.mul(grown))));
      });
    });
  });
  return sum;
});

export const EVER = -1e9;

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
  const shade = new Float32Array(POINTS * POINTS * 4);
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
      const ground = groundAt(positions[k * 3], positions[k * 3 + 2], heights[k] - around);
      shade.set([Math.min(1.1, Math.max(0.45, 1 + (heights[k] - around) * 80)), ground.damp, ground.dry - ground.deep, ground.tone], k * 4);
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
  geometry.setAttribute('aShade', new BufferAttribute(shade, 4));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  // Read back from the mesh's own points, because soilHeight() is too dear to ask a few thousand times in one picture.
  const heightAt = (x, z) => {
    const u = (x + span / 2) / step;
    const v = (z + span / 2) / step;
    if (!(u >= 0 && v >= 0 && u < POINTS - 1 && v < POINTS - 1)) return soilHeight(x, z);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fx = u - i;
    const fz = v - j;
    const low = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const high = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return low + (high - low) * fz;
  };
  return { geometry, heightAt };
}

// The mean brightness of farm_soil's colour picture, linear.
const CRUMB_MEAN = 0.059;

// Laid from the three sides by the normal, because a picture laid only from above is drawn out to streaks on every slope.
// ground is (damp, dry or deep as plus or minus, tone) as groundAt() in soil-height.js says.
export function earthAt(library, position, normal, ground) {
  const damp = ground.x;
  const dry = ground.y.max(0).min(1);
  const deep = ground.y.negate().max(0).min(1);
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
  const bright = luminance(color);
  let earth = mix(color, vec3(1.08, 0.975, 0.87).mul(bright), 0.84).mul(mix(float(0.335), float(0.117), damp));
  earth = mix(earth, vec3(1.13, 0.975, 0.82).mul(bright.mul(0.58)), dry.mul(0.85));
  earth = earth.mul(mix(vec3(1), vec3(0.4, 0.39, 0.38), deep)).mul(ground.z);

  // The second, finer layer: the pictures again, small and turned, and grain below 2 mm, faded out where a point is larger.
  const footprint = fwidth(position).length();
  const fine = smoothstep(0.0042, 0.0014, footprint);
  const speck = smoothstep(0.0026, 0.0009, footprint);
  const flatPlane = weight.y.greaterThanEqual(weight.x.max(weight.z));
  const side = weight.x.greaterThan(weight.z);
  const uv = flatPlane.select(position.xz, side.select(position.zy, position.xy));
  const u = flatPlane.select(vec3(1, 0, 0), side.select(vec3(0, 0, 1), vec3(1, 0, 0)));
  const v = flatPlane.select(vec3(0, 0, -1), vec3(0, -1, 0));
  const small = library.layer(CRUMB, vec2(uv.x.mul(0.34).sub(uv.y.mul(0.94)), uv.x.mul(0.94).add(uv.y.mul(0.34))).add(1.3), 0.17);
  const slope = vec2(small.slope.x.mul(0.34).add(small.slope.y.mul(0.94)), small.slope.y.mul(0.34).sub(small.slope.x.mul(0.94)));
  const relief = luminance(small.color).div(CRUMB_MEAN).clamp(0.35, 1.9);
  const grain = mx_noise_float(position.mul(560));
  const coarse = mx_noise_float(position.mul(210).add(5.3));
  const grained = mix(float(1), relief, fine.mul(0.22)).mul(grain.mul(speck.mul(0.12)).add(coarse.mul(fine.mul(0.08))).add(1).max(0.3));
  // Dark grains tinted brown, because the blue sky alone lights them and they read as mould.
  const dark = float(1).sub(grained).mul(3).clamp(0, 1).max(smoothstep(0.05, 0.02, bright));
  earth = earth.mul(grained).mul(mix(vec3(1), vec3(1.14, 0.97, 0.76), dark));
  const rough = vec3(mx_noise_float(position.mul(430).add(3.1)), grain, mx_noise_float(position.mul(430).add(23.5)));
  // Gentle, because a facet turned from the low sun is lit by the blue sky alone and speckles the earth like mould.
  bump = bump.mul(0.6).add(u.mul(slope.x).add(v.mul(slope.y)).mul(fine.mul(0.4))).add(rough.mul(speck.mul(0.22)));
  return { color: earth, bump, ao };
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
  const cell = positionGeometry.xz.add(HALF).div(CELL);
  const column = cell.x.floor().clamp(0, COLUMNS - 1);
  const row = cell.y.floor().clamp(0, ROWS - 1);
  const inside = cell.sub(vec2(column, row));
  const open = (c, r) => poseNode(poses.now, int(r.clamp(0, ROWS - 1)).mul(COLUMNS).add(int(c.clamp(0, COLUMNS - 1)))).at.w.clamp(0, 1);
  const own = open(column, row).oneMinus();
  const near = (there, distance) => there.oneMinus().mul(smoothstep(0.07, 0.015, distance));
  const cut = near(open(column.sub(1), row), inside.x.mul(CELL))
    .max(near(open(column.add(1), row), float(1).sub(inside.x).mul(CELL)))
    .max(near(open(column, row.sub(1)), inside.y.mul(CELL)))
    .max(near(open(column, row.add(1)), float(1).sub(inside.y).mul(CELL)));
  // Because heaped earth cannot stand against an open square: it runs out over the last 12 cm, or it is a spike like split wood.
  const past = [inside.x.mul(CELL), float(0), float(1).sub(inside.x).mul(CELL)];
  const beyond = [inside.y.mul(CELL), float(0), float(1).sub(inside.y).mul(CELL)];
  let held = float(1);
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dc && !dr) continue;
      const away = vec2(past[dc + 1], beyond[dr + 1]).length();
      held = held.mul(mix(float(1), smoothstep(0.005, 0.125, away), open(column.add(dc), row.add(dr))));
    }
  }
  return own.mul(cut).mul(held);
}

export async function createSoil(library, poses, tick) {
  const { geometry, heightAt } = await grid(tick);
  const shade = varying(attribute('aShade', 'vec4'));
  const fill = filling(poses);
  const filled = varying(fill);
  const local = positionGeometry;
  const made = craterHere(local.xz, clockNow, float(EVER));
  // Worked out at the points of the mesh, whose 8 mm are finer than anything a crater's colours show.
  const crater = varying(made);
  const STEP = 0.008;
  const slope = varying(vec2(craterHere(local.xz.add(vec2(STEP, 0)), clockNow, float(EVER)).x.sub(made.x), craterHere(local.xz.add(vec2(0, STEP)), clockNow, float(EVER)).x.sub(made.x)).div(STEP));
  // The mesh's stored normals know nothing of the filling, so there the facets' own are taken.
  const faceted = normalize(cross(dFdx(positionWorld), dFdy(positionWorld)));
  const stored = normalize(normalWorldGeometry.add(vec3(slope.x.negate(), 0, slope.y.negate())));
  const geo = normalize(mix(stored, faceted.mul(sign(faceted.y)), filled.clamp(0, 1)));
  const scorch = crater.y;
  const rim = crater.z;
  const thrown = crater.w;
  // No dry crest along the loose earth in a cut, because that lies between two sods and stays damp.
  const ring = ringHere();
  const damp = shade.y.max(ring).max(rim).max(thrown.mul(0.8));
  const dry = mix(shade.z, shade.z.min(0), filled.clamp(0, 1).max(ring).max(rim));
  const earth = earthAt(library, positionWorld, geo, vec3(damp, dry, shade.w));
  const world = normalize(geo.add(earth.bump.mul(0.95)));
  const covered = buried(poses);

  // Physical and not standard only for the weak glint: the sun's mirror share on dark earth is the warm light that reads as pink.
  const material = new MeshPhysicalNodeMaterial();
  material.specularIntensityNode = float(0.35);
  const lumps = mx_noise_float(vec3(local.x.mul(28), 0, local.z.mul(28))).mul(0.4).add(mx_noise_float(vec3(local.x.mul(11), 3, local.z.mul(11))).mul(0.5)).add(1);
  const filledY = local.y.add(fill.mul(0.055).mul(lumps.clamp(0.4, 1.4)));
  // Capped, because a rim that rises under a closed sod would poke up through its grass.
  const position = vec3(local.x, filledY.add(made.x).min(filledY.max(-0.012)), local.z);
  material.positionNode = position;
  const grain = mx_noise_float(positionWorld.mul(120));
  const fleck = smoothstep(0.45, 0.75, mx_noise_float(positionWorld.mul(71).add(5.1)));
  const ground = mix(earth.color.mul(covered.mul(0.6).add(0.4)), earth.color.mul(vec3(1.0, 0.85, 0.72)), filled).mul(ring.mul(-0.18).add(1));
  const fresh = mix(ground, ground.mul(vec3(0.6, 0.5, 0.42)), rim.mul(0.85));
  const color = Fn(() => {
    const made = fresh.toVar();
    If(craterCount.greaterThan(0), () => {
      // Darker than what lies around, because it comes up damp from below the trodden top soil.
      const spread = mix(made, earth.color.mul(vec3(0.4, 0.31, 0.23)).mul(grain.mul(0.9).add(1)), thrown.mul(0.92));
      const burnt = mix(vec3(0.009, 0.0095, 0.0105), vec3(0.075, 0.075, 0.077), fleck).mul(grain.mul(0.7).add(1));
      made.assign(mix(spread, burnt, scorch.mul(0.94)));
    });
    return made;
  })();
  material.colorNode = color;
  // Darker the deeper, because a hole takes little of the sky.
  const hollow = crater.x.negate().div(CRATER.depth).clamp(0, 1);
  material.aoNode = covered.mul(shade.x.min(1)).mul(earth.ao).mul(hollow.mul(-0.1).add(1));
  // The light the lit wall of a hole throws back into it, which no light here works out, and without which it reads as a shaft.
  material.emissiveNode = mix(color, earth.color, 0.65).add(EVEN).mul(vec3(1.35, 1.0, 0.72)).mul(hollow.sqrt().mul(THROWN_BACK)).mul(earth.ao);
  material.normalNode = cameraViewMatrix.mul(vec4(world, 0)).xyz;
  material.roughnessNode = mix(float(0.97), float(0.7), damp.mul(damp).mul(scorch.oneMinus())).max(dry.clamp(0, 1));
  material.metalnessNode = float(0);
  // Because three takes a mesh's speed from its unmoved points, and a hole of 14 cm would be smeared by the smoothing.
  material.mrtNode = ownSpeed(position, position);

  // A twin that looks the same, because only the struck one takes the dust's shadow and playing must not pay for it.
  const mesh = new Mesh(geometry, twinned(material, material.clone()));
  Object.assign(mesh, { castShadow: true, receiveShadow: true });
  return { mesh, heightAt };
}
