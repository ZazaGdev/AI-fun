import { BufferAttribute, BufferGeometry, Mesh } from 'three/webgpu';
import { attribute, positionGeometry, select, vec3 } from 'three/tsl';
import { CRATER, baseAt, craterFinal, craterNode } from '../blast/crater.js';
import { HIT, groundKind } from './height.js';

export const MOST_TRIANGLES = 60000;
const SKIRT = 0.3;
// Metres between points, closest where the rim is, because its sharp crest is what the low sun draws.
const SPACINGS = [[18, 1.25], [23, 0.62], [34, 0.38], [39, 0.6], [CRATER.reach, 0.9]];
const spacingAt = (r) => SPACINGS.find(([to]) => r < to)?.[1] ?? SPACINGS.at(-1)[1];
const LIFTED = -900;

function rings() {
  const out = [0];
  for (let r = spacingAt(0); r < CRATER.reach - 0.3; r += spacingAt(r)) out.push(r);
  out.push(CRATER.reach);
  return out.map((r) => ({ r, count: r ? Math.max(8, Math.round((2 * Math.PI * r) / spacingAt(r - 1e-3))) : 1 }));
}

export function craterGeometry() {
  const all = rings();
  // A skirt that goes down, because the cut ground has kerb steps the last ring cannot follow exactly.
  all.push({ r: CRATER.reach + 0.05, count: all.at(-1).count, under: SKIRT });
  const corners = all.reduce((sum, ring) => sum + ring.count, 0);
  const position = new Float32Array(corners * 3);
  const normal = new Float32Array(corners * 3);
  const base = new Float32Array(corners);
  const kind = new Float32Array(corners * 3);
  const height = (x, z) => baseAt(x, z) + craterFinal(x, z);
  let at = 0;
  for (const ring of all) {
    ring.first = at;
    for (let i = 0; i < ring.count; i++, at++) {
      const angle = (i / ring.count) * Math.PI * 2;
      const [x, z] = [HIT.x + Math.cos(angle) * ring.r, HIT.z + Math.sin(angle) * ring.r];
      base[at] = baseAt(x, z) - (ring.under ?? 0);
      position.set([x, height(x, z) - (ring.under ?? 0), z], at * 3);
      const e = 0.3;
      const tilt = ring.r < CRATER.reach - 0.5 ? [(height(x - e, z) - height(x + e, z)) / (2 * e), 1, (height(x, z - e) - height(x, z + e)) / (2 * e)] : [-0.052, 1, 0];
      const size = Math.hypot(...tilt);
      normal.set(tilt.map((v) => v / size), at * 3);
      kind.set(groundKind(x, z), at * 3);
    }
  }
  const index = [];
  for (let k = 0; k + 1 < all.length; k++) {
    const [inner, outer] = [all[k], all[k + 1]];
    let [i, j] = [0, 0];
    const corner = (ring, n) => ring.first + (n % ring.count);
    while ((inner.count > 1 && i < inner.count) || j < outer.count) {
      // The next step goes to whichever ring lags behind in angle, so that no triangle grows long and thin.
      if (inner.count > 1 && i < inner.count && (j >= outer.count || (i + 1) / inner.count <= (j + 1) / outer.count)) {
        index.push(corner(inner, i), corner(inner, i + 1), corner(outer, j));
        i++;
      } else {
        index.push(corner(inner, i), corner(outer, j + 1), corner(outer, j));
        j++;
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('kind', new BufferAttribute(kind, 3));
  geometry.setAttribute('base', new BufferAttribute(base, 1));
  geometry.setIndex(index);
  return geometry;
}

/** Where the patch stands: flat ground before the hit (hidden far below), the crater growing after it. */
export function cratered(strike) {
  const grown = craterNode(positionGeometry.xz, strike.since);
  const y = attribute('base', 'float').add(grown);
  return vec3(positionGeometry.x, select(strike.since.lessThan(0), LIFTED, y), positionGeometry.z);
}

export function createCraterPatch(material) {
  const mesh = new Mesh(craterGeometry(), material);
  Object.assign(mesh, { receiveShadow: true, castShadow: true, frustumCulled: false });
  return mesh;
}
