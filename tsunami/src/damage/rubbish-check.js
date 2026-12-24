import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, If, abs, float, hash, instanceIndex, int, ivec2, length, max, min, mix, select, storage, texture, textureLoad, uint, vec2, vec4 } from 'three/tsl';
import { GRID } from '../ground/height.js';
import { gridUv } from '../water/shape.js';

const NEAR = 0.6;
const [BACK, AHEAD, GAP] = [-8, 3, 0.4];
/** In metres: a board counts as standing with an end this high over the water, because a short one that bobs is no flaw. */
const END = 1;
const OVER = 0.4;

/** How far the pieces that float are over the drawn water, because the boards that stood over the crest were no bodies. */
export function createRubbishCheck(renderer, { rubbish, shape, sim }) {
  const { pose, turn, boards, count } = rubbish.drawn;
  const attribute = new StorageBufferAttribute(new Float32Array(count * 4), 4);
  const out = storage(attribute, 'vec4', count);
  const [poses, turns] = [pose, turn].map((a) => storage(a, 'vec4', count).toReadOnly());
  const { jump, flow } = sim.dress;
  const inHouse = (xz) => textureLoad(sim.solidAt, ivec2(xz.sub(vec2(GRID.x0, GRID.z0)).div(GRID.dx))).x.greaterThan(0.1);

  const read = Fn(() => {
    const p = poses.element(instanceIndex).toVar();
    const q = turns.element(instanceIndex).toVar();
    const highest = float(-100).toVar();
    // Not in a house, because what lies on a roof or drifts through a ground floor has no drawn water beside it.
    If(p.w.greaterThan(0.5).and(inHouse(p.xz).not()), () => {
      const front = texture(jump, gridUv(p.xz), 0).zw.toVar();
      const heading = front.div(max(length(front), 0.05)).toVar();
      // The front carries its water up to six metres forward, so the water at a place comes from one further back.
      for (let k = BACK; k <= AHEAD; k += GAP) {
        const from = p.xz.add(heading.mul(k)).toVar();
        const s = shape.surface(from, float(0.25)).toVar();
        const counts = length(s.xz.sub(p.xz)).lessThan(NEAR).and(texture(flow, gridUv(from), 0).x.greaterThan(-15));
        highest.assign(max(highest, select(counts, s.y, -100)));
      }
    });
    const i = int(instanceIndex);
    const size = boards.reduceRight((rest, { until, size: [a, b] }) => select(i.lessThan(until), mix(vec2(a), vec2(b), hash(uint(instanceIndex).mul(uint(17)).add(uint(1))).pow(2)).x, rest), float(0)).toVar();
    const steep = min(1, abs(q.x.mul(q.y).add(q.z.mul(q.w)).mul(2)));
    out.element(instanceIndex).assign(vec4(select(highest.greaterThan(-50), p.y.sub(highest), -100), steep, size, p.x));
  })().compute(count);

  return async () => {
    renderer.compute(read);
    const data = new Float32Array(await renderer.getArrayBufferAsync(attribute));
    const found = { seen: 0, over: 0, standing: 0, highest: 0, end: 0, at: null };
    for (let k = 0; k < rubbish.drawn.loose * 4; k += 4) {
      const [over, steep, size, x] = data.subarray(k, k + 4);
      if (over < -50) continue;
      found.seen++;
      const end = over + size / 2 * steep;
      if (over > OVER) found.over++;
      if (size && end > END) found.standing++;
      if (over > found.highest) Object.assign(found, { highest: over, at: x });
      found.end = Math.max(found.end, size ? end : 0);
    }
    return found;
  };
}
