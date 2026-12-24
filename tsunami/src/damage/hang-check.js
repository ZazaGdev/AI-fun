import { groundHeight } from '../ground/height.js';

const MOST_POINTS = 160;
const GAP = 0.35;
const OUTSIDE = 0.4;

const spun = ([x, y, z, w], v) => {
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]];
};

/** Looks at what is drawn and not at the body alone, because a sloping roof once floated as an upright box 3 m high. */
export function createHangCheck({ scene, damage, sim }) {
  let shapes = null;
  const gather = () => {
    shapes = new Map();
    scene.traverse(({ geometry }) => {
      const piece = geometry?.getAttribute('piece');
      if (!piece || piece.isInstancedBufferAttribute) return;
      const { array } = geometry.getAttribute('position');
      for (let i = 0; i < piece.count; i++) {
        const id = piece.array[i];
        if (!shapes.has(id)) shapes.set(id, []);
        shapes.get(id).push([array[i * 3], array[i * 3 + 1], array[i * 3 + 2]]);
      }
    });
    for (const [id, points] of shapes) if (points.length > MOST_POINTS) shapes.set(id, points.filter((_, i) => i % Math.ceil(points.length / MOST_POINTS) === 0));
  };
  // Not its corners alone, because a tree 5 m long that drifts across a step in the flood has both ends in the air and its middle in the water.
  const PARTS = [-0.5, -0.25, 0, 0.25, 0.5];
  const filled = ([x, y, z]) => PARTS.flatMap((a) => PARTS.flatMap((b) => PARTS.map((c) => [a * x, b * y, c * z])));

  return () => {
    if (!shapes) gather();
    const out = [];
    for (const b of damage.bodies.list) {
      if (b.retired) continue;
      const drawn = shapes.get(b.id)?.map((v) => spun(b.parts[0].turn, v).map((c, k) => c + b.parts[0].by[k]));
      // Along its middle too, because a beam is drawn with corners at its ends alone and both stand in the air when it lies over a crest.
      const isBeam = b.size.filter((n) => n < 0.5).length === 2;
      const points = drawn && !isBeam ? drawn : [...(drawn ?? []), ...filled(b.size)];
      const name = `${b.kind} ${b.id} at ${b.at.map((n) => n.toFixed(1))}`;
      const away = drawn ? drawn.filter((v) => v.some((c, k) => Math.abs(c) > b.size[k] * 0.75 + OUTSIDE)).length / drawn.length : 0;
      if (away > 0.2) out.push({ id: b.id, text: `${name}: ${Math.round(away * 100)} % of its shape lies outside its body` });
      if (!b.body.numColliders() || !b.body.mass()) out.push({ id: b.id, text: `${name}: it lost its collider and its weight, look at drop() in bodies.js` });
      if (damage.bodies.touches(b)) continue;
      let gap = Infinity;
      for (const v of points) {
        const [x, y, z] = spun(b.turn, v).map((c, k) => c + b.at[k]);
        // The bodies read the water between cells, so at a wall the wet cells beside a dry one carry them, as they carry the drawn water.
        gap = Math.min(gap, y - Math.max(groundHeight(x, z), sim.waterAt(x, z)?.level ?? -Infinity, damage.water(x, z)?.level ?? -Infinity));
      }
      if (gap > GAP) out.push({ id: b.id, text: `${name}: ${gap.toFixed(2)} m over ground and water`, rising: b.speed[1] });
    }
    return out;
  };
}
