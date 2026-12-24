const CARRIERS = ['wall', 'infill', 'shopfront', 'gable'];
const RIDERS = ['glass', 'shutter', 'railing', 'sign', 'awning', 'cooler', 'cloth', 'door'];
const [INTO, REACH] = [0.35, 1.3];

export const times = (q, p) => [q[3] * p[0] + q[0] * p[3] + q[1] * p[2] - q[2] * p[1], q[3] * p[1] - q[0] * p[2] + q[1] * p[3] + q[2] * p[0], q[3] * p[2] + q[0] * p[1] - q[1] * p[0] + q[2] * p[3], q[3] * p[3] - q[0] * p[0] - q[1] * p[1] - q[2] * p[2]];
export const spun = ([x, y, z, w], v) => {
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]];
};

/** Where pieces sit in a body, in the body's own axes, because the body's turn is put on top again whenever they are drawn. */
export function heldBy(at, turn, list, where) {
  const back = [-turn[0], -turn[1], -turn[2], turn[3]];
  return list.map(({ id }) => {
    const own = where(id);
    return { id, by: spun(back, own.at.map((v, k) => v - at[k])), turn: times(back, own.turn) };
  });
}

export function sortParts(pieces, buildings) {
  const riders = new Map();
  const front = new Map();
  const parts = new Map(buildings.map((b) => [b.id, []]));
  for (const p of pieces.list) if (p.building >= 0) parts.get(p.building)?.push(p);
  for (const b of buildings) {
    if (!b.detailed) continue;
    const mine = parts.get(b.id);
    for (const p of mine) {
      const [x, , z] = p.at;
      const gaps = [[x - b.x0, -1, 0], [b.x1 - x, 1, 0], [z - b.z0, 0, -1], [b.z1 - z, 0, 1]].sort((one, two) => one[0] - two[0]);
      const [gap, nx, nz] = gaps[0];
      front.set(p.id, { x: x + nx * (gap + REACH), z: z + nz * (gap + REACH), nx, nz });
    }
    const carriers = mine.filter((p) => CARRIERS.includes(p.kind));
    for (const p of mine) {
      if (!RIDERS.includes(p.kind)) continue;
      const own = front.get(p.id);
      const carrier = carriers.find((c) => {
        const { nx, nz } = front.get(c.id);
        return c.id !== p.id && nx === own.nx && nz === own.nz && [0, 1, 2].every((k) => Math.abs(p.at[k] - c.at[k]) < c.size[k] / 2 + INTO + (k === 1 ? 0 : 0.1));
      });
      if (carrier) riders.set(carrier.id, [...(riders.get(carrier.id) ?? []), p.id]);
    }
  }
  return { riders, front, parts };
}
