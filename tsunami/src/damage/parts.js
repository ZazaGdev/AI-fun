const CARRIERS = ['wall', 'infill', 'shopfront', 'gable'];
const RIDERS = ['glass', 'shutter', 'railing', 'sign', 'awning', 'cooler', 'cloth', 'door'];
const [INTO, REACH] = [0.35, 1.3];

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
