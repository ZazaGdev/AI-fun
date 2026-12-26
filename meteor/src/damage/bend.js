// The nodes of the lattice are further apart than a wall is thick, so the skin from a full room to an empty street came
// out through the face of the wall as a steep bank. The two rows beside a wall that stands are moved into its thickness.
const OUTER = 0.12;
const INNER = 0.22;
// As in rubble.js: on the line of a wall counts as outside it.
const ON_LINE = 0.05;
// Of a whole half cell. A triangle flatter than this is as good as turned over.
const LEAST_AREA = 0.02;
// Finely, because how far a torn wall stands changes within a few tenths of a metre.
const LOOK_EVERY = 0.15;

export const CUT = { west: 1, east: 2, north: 4, south: 8 };

export function bendToWalls({ x0, z0, nx, nz, pitch, high }, walls, standsOver) {
  const moveX = new Float32Array(nx * nz), moveZ = new Float32Array(nx * nz);
  const cut = new Uint8Array(nx * nz), taken = new Uint8Array(nx * nz), bent = new Uint8Array(nx * nz);
  const px = (k) => x0 + (k % nx) * pitch + moveX[k];
  const pz = (k) => z0 + Math.floor(k / nx) * pitch + moveZ[k];
  const upright = (a, b, c) => (px(b) - px(a)) * (pz(c) - pz(a)) - (pz(b) - pz(a)) * (px(c) - px(a)) > LEAST_AREA * pitch * pitch;
  const sound = (node) => {
    const i = node % nx, j = (node - i) / nx;
    for (let q = Math.max(0, j - 1); q <= Math.min(nz - 2, j); q++) {
      for (let p = Math.max(0, i - 1); p <= Math.min(nx - 2, i); p++) {
        const k = q * nx + p;
        if (!upright(k, k + 1, k + nx) || !upright(k + nx + 1, k + nx, k + 1)) return false;
      }
    }
    return true;
  };

  const bare = (node) => {
    const i = node % nx, j = (node - i) / nx;
    for (let q = Math.max(0, j - 2); q <= Math.min(nz - 1, j + 2); q++) {
      for (let p = Math.max(0, i - 2); p <= Math.min(nx - 1, i + 2); p++) if (high[q * nx + p] > 0) return false;
    }
    return true;
  };
  let pairs = [];
  for (const { axis, at, low, high, inward, stands } of walls) {
    const [across, along, lines, rows] = axis ? [z0, x0, nz, nx] : [x0, z0, nx, nz];
    const outer = inward > 0 ? Math.floor((at + ON_LINE - across) / pitch) : Math.ceil((at - ON_LINE - across) / pitch);
    const inner = outer + inward;
    if (Math.min(outer, inner) < 0 || Math.max(outer, inner) >= lines) continue;
    const move = axis ? moveZ : moveX;
    const bit = axis ? 2 : 1;
    const toInner = axis ? (inward > 0 ? CUT.south : CUT.north) : (inward > 0 ? CUT.east : CUT.west);
    const toOuter = axis ? (inward > 0 ? CUT.north : CUT.south) : (inward > 0 ? CUT.west : CUT.east);
    // One row past each end too, or the cell at the corner would still blend with the inside.
    const first = Math.max(0, Math.ceil((low - pitch - along) / pitch));
    const last = Math.min(rows - 1, Math.floor((high + pitch - along) / pitch));
    // Asked once a place of each wall, because how far it stands is slow to work out on the start.
    const count = Math.ceil((high - low) / LOOK_EVERY);
    const seen = new Uint8Array(count + 1);
    const standsAt = (n) => (seen[n] || (seen[n] = stands(Math.min(high, low + n * LOOK_EVERY)) > standsOver ? 2 : 1)) === 2;
    for (let v = first; v <= last; v++) {
      const a = axis ? outer * nx + v : v * nx + outer;
      const c = axis ? inner * nx + v : v * nx + inner;
      // Most walls of the town have no rubble near them, and asking how far they stand takes time on the start.
      if (bare(a) && bare(c)) continue;
      // From where the node is now too: the other wall of a corner may have moved it along this one.
      const was = along + v * pitch, is = axis ? px(a) : pz(a);
      const from = Math.min(count, Math.max(0, Math.floor((Math.min(was, is) - 1.5 * pitch - low) / LOOK_EVERY)));
      const to = Math.min(count, Math.max(0, Math.ceil((Math.max(was, is) + 1.5 * pitch - low) / LOOK_EVERY)));
      let n = from;
      while (n <= to && !standsAt(n)) n++;
      if (n > to) continue;
      if ((taken[a] | taken[c]) & bit) continue;
      move[a] = at + inward * OUTER - (across + outer * pitch);
      move[c] = at + inward * INNER - (across + inner * pitch);
      taken[a] |= bit;
      taken[c] |= bit;
      pairs.push({ a, c, move, bit, toInner, toOuter });
    }
  }
  // Only once all have moved, because at a corner a row moved alone skews cells that the next row sets right.
  for (let before = -1; before !== pairs.length;) {
    before = pairs.length;
    pairs = pairs.filter(({ a, c, move, bit }) => {
      if (sound(a) && sound(c)) return true;
      move[a] = 0;
      move[c] = 0;
      taken[a] &= ~bit;
      taken[c] &= ~bit;
      return false;
    });
  }
  for (const { a, c, toInner, toOuter } of pairs) {
    cut[a] |= toInner;
    cut[c] |= toOuter;
  }

  // A node moves less than two cells, and its triangles reach one further: within that a place may lie in another cell
  // than the regular lattice says.
  for (let k = 0; k < taken.length; k++) {
    if (!taken[k]) continue;
    const i = k % nx, j = (k - i) / nx;
    for (let q = Math.max(0, j - 3); q <= Math.min(nz - 1, j + 2); q++) {
      for (let p = Math.max(0, i - 3); p <= Math.min(nx - 1, i + 2); p++) bent[q * nx + p] = 1;
    }
  }

  // One object for every answer, because every corner of a piece near a wall asks.
  const found = { a: 0, b: 0, c: 0, s: 0, t: 0 };
  const inTriangle = (x, z, i, j, upper) => {
    const k = j * nx + i;
    const a = upper ? k + nx + 1 : k, b = upper ? k + nx : k + 1, c = upper ? k + 1 : k + nx;
    const ax = x0 + (upper ? i + 1 : i) * pitch + moveX[a], az = z0 + (upper ? j + 1 : j) * pitch + moveZ[a];
    const ux = x0 + (upper ? i : i + 1) * pitch + moveX[b] - ax, uz = z0 + (upper ? j + 1 : j) * pitch + moveZ[b] - az;
    const vx = x0 + (upper ? i + 1 : i) * pitch + moveX[c] - ax, vz = z0 + (upper ? j : j + 1) * pitch + moveZ[c] - az;
    const wx = x - ax, wz = z - az;
    const det = ux * vz - uz * vx;
    found.a = a;
    found.b = b;
    found.c = c;
    found.s = (wx * vz - wz * vx) / det;
    found.t = (ux * wz - uz * wx) / det;
    return Math.min(found.s, found.t, 1 - found.s - found.t);
  };

  function locate(x, z, i, j) {
    let p = i, q = j, upper = (x - x0) / pitch - i + (z - z0) / pitch - j > 1 ? 1 : 0;
    for (let step = 0; step < 12; step++) {
      const least = inTriangle(x, z, p, q, upper);
      if (least >= -1e-5) return found;
      if (least === found.s) {
        p = Math.min(nx - 2, Math.max(0, upper ? p + 1 : p - 1));
        upper ^= 1;
      } else if (least === found.t) {
        q = Math.min(nz - 2, Math.max(0, upper ? q + 1 : q - 1));
        upper ^= 1;
      } else upper ^= 1;
    }
    // A walk can go round in a ring among skewed triangles.
    let best = -Infinity, bp = i, bq = j, bu = 0;
    for (let n = Math.max(0, j - 3); n <= Math.min(nz - 2, j + 3); n++) {
      for (let m = Math.max(0, i - 3); m <= Math.min(nx - 2, i + 3); m++) {
        for (let u = 0; u < 2; u++) {
          const least = inTriangle(x, z, m, n, u);
          if (least > best) {
            best = least;
            bp = m;
            bq = n;
            bu = u;
          }
        }
      }
    }
    inTriangle(x, z, bp, bq, bu);
    return found;
  }

  return { moveX, moveZ, cut, taken, bent, locate };
}
