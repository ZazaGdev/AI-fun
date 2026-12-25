import { SQUARE, cityHeight, groundHeight } from '../ground/height.js';
import { LAMP_MAP } from '../materials/lamplight.js';

export const LAMP_SIZE = { width: Math.round(LAMP_MAP.wide / LAMP_MAP.texel), height: Math.round(LAMP_MAP.deep / LAMP_MAP.texel) };
export const LAMP_REACH = 24;
export const LANTERN = { out: 1.55, up: 7 };
const STREET_POWER = 128;
// Weaker and shorter, because ten wide pools overlapped into one even orange with no shade left between them.
const SQUARE_POWER = 112;
const SQUARE_REACH = 15;
const SHOP_POWER = 9;
const ANGLES = 720;
const SOFT = 0.4;
const SKIN = 0.45;

export function lampList(places, buildings) {
  const out = [];
  for (const p of places) {
    if (p.kind !== 'lamp') continue;
    const square = p.x > SQUARE.x0 && p.x < SQUARE.x1 && p.z > SQUARE.z0 && p.z < SQUARE.z1;
    out.push({ x: p.x - LANTERN.out * Math.sin(p.yaw), z: p.z - LANTERN.out * Math.cos(p.yaw), y: groundHeight(p.x, p.z) + LANTERN.up, power: square ? SQUARE_POWER : STREET_POWER, reach: square ? SQUARE_REACH : LAMP_REACH });
  }
  for (const b of buildings) for (const s of b.shops ?? []) {
    if (s.lit) out.push({ x: s.x + s.nx * 1.3, z: s.z + s.nz * 1.3, y: s.y, power: SHOP_POWER * s.wide });
  }
  return out;
}

function walls(buildings) {
  const { x0, z0, texel } = LAMP_MAP;
  const { width, height } = LAMP_SIZE;
  const state = new Uint8Array(width * height);
  const pushed = new Map();
  for (const b of buildings) {
    const i0 = Math.max(0, Math.ceil((b.x0 - x0) / texel - 0.5));
    const i1 = Math.min(width - 1, Math.floor((b.x1 - x0) / texel - 0.5));
    const j0 = Math.max(0, Math.ceil((b.z0 - z0) / texel - 0.5));
    const j1 = Math.min(height - 1, Math.floor((b.z1 - z0) / texel - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * texel;
      const z = z0 + (j + 0.5) * texel;
      const edges = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z];
      const near = Math.min(...edges);
      const k = j * width + i;
      if (near > SKIN) {
        state[k] = 2;
        continue;
      }
      const side = edges.indexOf(near);
      // A wall reads the map just outside itself, but the ground at its foot blends in these texels too.
      state[k] = 1;
      pushed.set(k, side === 0 ? [b.x0 - 0.05, z] : side === 1 ? [b.x1 + 0.05, z] : side === 2 ? [x, b.z0 - 0.05] : [x, b.z1 + 0.05]);
    }
  }
  return { state, pushed };
}

function reachOfLight(lamp, near, depth) {
  depth.fill(LAMP_REACH + 1);
  for (let a = 0; a < ANGLES; a++) {
    const angle = (a / ANGLES) * Math.PI * 2;
    const dx = Math.cos(angle) || 1e-9;
    const dz = Math.sin(angle) || 1e-9;
    for (const b of near) {
      const tx0 = (b.x0 - lamp.x) / dx;
      const tx1 = (b.x1 - lamp.x) / dx;
      const tz0 = (b.z0 - lamp.z) / dz;
      const tz1 = (b.z1 - lamp.z) / dz;
      const into = Math.max(Math.min(tx0, tx1), Math.min(tz0, tz1));
      const out = Math.min(Math.max(tx0, tx1), Math.max(tz0, tz1));
      if (out > 0 && into < out && into < depth[a]) depth[a] = Math.max(0, into);
    }
  }
}

// The materials cannot read the shadow map for their own glow, and a pool must not show in full sun.
function sunShare(buildings, { azimuth, elevation }) {
  const { x0, z0, texel } = LAMP_MAP;
  const { width, height } = LAMP_SIZE;
  const [sx, sz] = [Math.cos(azimuth), Math.sin(azimuth)];
  // Swept column by column from the sea, which only works while the sun stands over it.
  if (sx > -0.5) return null;
  const tops = new Float32Array(width * height).fill(-100);
  for (const b of buildings) {
    const top = b.ground + b.height + (b.flat ? 0 : 1.2);
    for (let j = Math.max(0, Math.floor((b.z0 - z0) / texel)); j < Math.min(height, Math.ceil((b.z1 - z0) / texel)); j++) {
      for (let i = Math.max(0, Math.floor((b.x0 - x0) / texel)); i < Math.min(width, Math.ceil((b.x1 - x0) / texel)); i++) tops[j * width + i] = top;
    }
  }
  const shift = -sz / sx;
  const drop = (texel / -sx) * Math.tan(elevation);
  const shadow = new Float32Array(width * height).fill(-100);
  const share = new Float32Array(width * height);
  for (let i = 0; i < width; i++) {
    const ground = cityHeight(x0 + (i + 0.5) * texel);
    for (let j = 0; j < height; j++) {
      const k = j * width + i;
      if (i) {
        const from = Math.min(height - 1.001, Math.max(0, j + shift));
        const low = Math.floor(from);
        const t = from - low;
        const a = low * width + i - 1;
        const here = Math.max(shadow[a], tops[a]);
        const there = Math.max(shadow[a + width], tops[a + width]);
        shadow[k] = here + (there - here) * t - drop;
      }
      share[k] = Math.min(1, Math.max(0, (ground + 0.5 - shadow[k]) / 0.6));
    }
  }
  return share;
}

export function bakeLamps(lamps, buildings, { sun } = {}) {
  const { x0, z0, texel, high } = LAMP_MAP;
  const { width, height } = LAMP_SIZE;
  const data = new Float32Array(width * height * 4);
  const { state, pushed } = walls(buildings);
  const depth = new Float32Array(ANGLES);
  for (const lamp of lamps) {
    const reach = lamp.reach ?? LAMP_REACH;
    const near = buildings.filter((b) => Math.hypot(Math.max(b.x0 - lamp.x, 0, lamp.x - b.x1), Math.max(b.z0 - lamp.z, 0, lamp.z - b.z1)) < LAMP_REACH);
    reachOfLight(lamp, near, depth);
    const i0 = Math.max(0, Math.floor((lamp.x - reach - x0) / texel));
    const i1 = Math.min(width - 1, Math.ceil((lamp.x + reach - x0) / texel));
    const j0 = Math.max(0, Math.floor((lamp.z - reach - z0) / texel));
    const j1 = Math.min(height - 1, Math.ceil((lamp.z + reach - z0) / texel));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * width + i;
      if (state[k] === 2) continue;
      let x = x0 + (i + 0.5) * texel;
      let z = z0 + (j + 0.5) * texel;
      if (state[k] === 1) [x, z] = pushed.get(k);
      const dx = x - lamp.x;
      const dz = z - lamp.z;
      const flat = dx * dx + dz * dz;
      if (flat >= reach * reach) continue;
      const far = Math.sqrt(flat);
      const turn = (Math.atan2(dz, dx) / (Math.PI * 2) + 1) % 1 * ANGLES;
      const a = Math.floor(turn) % ANGLES;
      const t = turn - Math.floor(turn);
      const reach0 = Math.min(1, Math.max(0, (depth[a] + SOFT / 2 - far) / SOFT));
      const reach1 = Math.min(1, Math.max(0, (depth[(a + 1) % ANGLES] + SOFT / 2 - far) / SOFT));
      const seen = reach0 + (reach1 - reach0) * t;
      if (seen <= 0) continue;
      const edge = 1 - flat / (reach * reach);
      const strength = (lamp.power * edge * edge * seen) / (flat + high * high);
      data[k * 4] += strength;
      data[k * 4 + 1] -= strength * dx;
      data[k * 4 + 2] -= strength * dz;
      data[k * 4 + 3] += strength * lamp.y;
    }
  }
  const share = sun && sunShare(buildings, sun);
  for (let k = 0; k < width * height; k++) {
    const strength = data[k * 4];
    if (!strength) continue;
    data[k * 4 + 1] /= strength;
    data[k * 4 + 2] /= strength;
    data[k * 4 + 3] /= strength;
    if (share) data[k * 4] = strength * (1 - 0.85 * share[k]);
  }
  spread(data, width, height);
  spread(data, width, height);
  return { data, width, height };
}

// The card blends neighbouring texels, and a dark one holding height 0 would lift the strength beside it.
function spread(data, width, height) {
  const fill = [];
  for (let j = 1; j < height - 1; j++) for (let i = 1; i < width - 1; i++) {
    const k = (j * width + i) * 4;
    if (data[k + 3]) continue;
    for (const step of [-4, 4, -width * 4, width * 4]) {
      if (!data[k + step + 3]) continue;
      fill.push(k, k + step);
      break;
    }
  }
  for (let n = 0; n < fill.length; n += 2) for (let c = 1; c < 4; c++) data[fill[n] + c] = data[fill[n + 1] + c];
}
