const BLOCK = 8;

function faceNormals(points, triangles) {
  const normals = new Float32Array(points.length);
  for (let f = 0; f < triangles.length; f += 3) {
    const [a, b, c] = [triangles[f] * 3, triangles[f + 1] * 3, triangles[f + 2] * 3];
    const ux = points[b] - points[a];
    const uy = points[b + 1] - points[a + 1];
    const uz = points[b + 2] - points[a + 2];
    const vx = points[c] - points[a];
    const vy = points[c + 1] - points[a + 1];
    const vz = points[c + 2] - points[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const at of [a, b, c]) for (let k = 0; k < 3; k++) normals[at + k] += n[k];
  }
  for (let i = 0; i < normals.length; i += 3) {
    const long = Math.sqrt(normals[i] ** 2 + normals[i + 1] ** 2 + normals[i + 2] ** 2) || 1;
    for (let k = 0; k < 3; k++) normals[i + k] /= long;
  }
  return normals;
}

// `exact: false` leaves the normals to the faces, for a solid too large to be asked a dozen times at every vertex.
export function surfaceNets(distance, lo, hi, cell, { exact = true } = {}) {
  const count = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / cell / BLOCK) * BLOCK + 1);
  const [nx, ny, nz] = count;
  const values = new Float32Array(nx * ny * nz);
  const index = (i, j, k) => i + nx * (j + ny * k);
  const at = (i, j, k) => [lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell];

  const reach = (BLOCK * cell * Math.sqrt(3)) / 2 + cell * 3;
  for (let bk = 0; bk < nz - 1; bk += BLOCK) {
    for (let bj = 0; bj < ny - 1; bj += BLOCK) {
      for (let bi = 0; bi < nx - 1; bi += BLOCK) {
        const half = BLOCK / 2;
        const middle = distance(at(bi + half, bj + half, bk + half));
        const far = Math.abs(middle) > reach;
        for (let k = bk; k <= bk + BLOCK; k++) {
          for (let j = bj; j <= bj + BLOCK; j++) {
            for (let i = bi; i <= bi + BLOCK; i++) {
              const n = index(i, j, k);
              if (!far) values[n] = distance(at(i, j, k));
              else if (values[n] === 0) values[n] = middle;
            }
          }
        }
      }
    }
  }

  const vertexOf = new Int32Array(nx * ny * nz).fill(-1);
  const positions = [];
  const corners = [];
  for (let c = 0; c < 8; c++) corners.push([c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  const edges = [];
  for (let a = 0; a < 8; a++) for (let axis = 0; axis < 3; axis++) if (!(a & (1 << axis))) edges.push([a, a | (1 << axis)]);
  const seen = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          seen[c] = values[index(i + corners[c][0], j + corners[c][1], k + corners[c][2])];
          if (seen[c] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        const sum = [0, 0, 0];
        let hits = 0;
        for (const [a, b] of edges) {
          if (seen[a] < 0 === seen[b] < 0) continue;
          const t = seen[a] / (seen[a] - seen[b]);
          for (let x = 0; x < 3; x++) sum[x] += corners[a][x] + (corners[b][x] - corners[a][x]) * t;
          hits++;
        }
        vertexOf[index(i, j, k)] = positions.length / 3;
        positions.push(lo[0] + (i + sum[0] / hits) * cell, lo[1] + (j + sum[1] / hits) * cell, lo[2] + (k + sum[2] / hits) * cell);
      }
    }
  }

  const triangles = [];
  const step = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const n = index(i, j, k);
        for (let axis = 0; axis < 3; axis++) {
          const a = values[n];
          const b = values[n + step[axis]];
          if (a < 0 === b < 0) continue;
          const u = step[(axis + 1) % 3];
          const v = step[(axis + 2) % 3];
          const quad = [vertexOf[n - u - v], vertexOf[n - v], vertexOf[n], vertexOf[n - u]];
          if (quad.includes(-1)) continue;
          const [p, q, r, s] = a < 0 ? quad : quad.reverse();
          triangles.push(p, q, r, p, r, s);
        }
      }
    }
  }

  const points = new Float32Array(positions);
  const normals = new Float32Array(points.length);
  if (!exact) return { positions: points, normals: faceNormals(points, triangles), indices: new Uint32Array(triangles) };
  const e = cell * 0.35;
  for (let n = 0; n < points.length; n += 3) {
    let p = [points[n], points[n + 1], points[n + 2]];
    let g = [0, 0, 0];
    for (let pass = 0; pass < 2; pass++) {
      g = [0, 1, 2].map((a) => {
        const up = [...p];
        const down = [...p];
        up[a] += e;
        down[a] -= e;
        return distance(up) - distance(down);
      });
      const long = Math.hypot(...g) || 1;
      g = g.map((v) => v / long);
      if (pass === 0) {
        const off = distance(p);
        p = p.map((v, a) => v - g[a] * Math.max(-cell, Math.min(cell, off)));
      }
    }
    points.set(p, n);
    normals.set(g, n);
  }
  return { positions: points, normals, indices: new Uint32Array(triangles) };
}
