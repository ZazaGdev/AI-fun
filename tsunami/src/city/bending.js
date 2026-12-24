import { StorageBufferAttribute } from 'three/webgpu';
import { attribute, cos, mix, normalize, positionGeometry, sin, smoothstep, storage, uint, vec3 } from 'three/tsl';

const MOST_PLANTS = 1536;
const WIDTH = 16;
/** The share of the turn that the lower part of a stem takes, because the water pushes there and above it nothing bends the wood. */
const LOWER = 0.72;

const sinc = (v) => { const q = v.mul(v); return q.mul(q).div(120).sub(q.div(6)).add(1); };

function leaned(v, way, angle) {
  const along = v.x.mul(way.x).add(v.z.mul(way.y));
  const moved = along.mul(cos(angle)).add(v.y.mul(sin(angle))).sub(along);
  return vec3(v.x.add(way.x.mul(moved)), v.y.mul(cos(angle)).sub(along.mul(sin(angle))), v.z.add(way.y.mul(moved)));
}

const split = (v) => { const angle = v.length(); return [v.div(angle.max(1e-5)), angle]; };

/**
 * The bend of every plant, in the plant's own axes, so that one which is torn out takes its bend along.
 * The tilt of the root is not in here: that turns the whole piece.
 */
export function createBending(first) {
  const buffer = new StorageBufferAttribute(new Float32Array(MOST_PLANTS * WIDTH), 4);
  const table = storage(buffer, 'vec4', MOST_PLANTS * (WIDTH / 4)).toReadOnly();
  const { array } = buffer;
  const goal = new Float32Array(MOST_PLANTS * 4);
  let count = 0;
  let touched = new Set();
  let moving = new Set();

  const read = (was) => {
    const at = attribute('piece', 'uint').sub(uint(first)).mul(WIDTH / 4);
    const [bend, shape, pivot] = [table.element(at.add(was ? 1 : 0)).toVar(), table.element(at.add(2)).toVar(), table.element(at.add(3)).toVar()];
    const hold = attribute('extra', 'vec4').w;
    const [tall, knee, base] = [shape.x, shape.y, shape.z];
    const [way, angle] = split(bend.xy);
    const [crownWay, crownAngle] = split(bend.zw);
    const tips = smoothstep(0.4, 2.1, attribute('extra', 'vec4').z).mul(0.75).add(0.55);
    // Because a palm crown that turns as one looks like a stiff umbrella: tips trail, and leaves that face the current fold over it.
    const side = positionGeometry.xz.sub(pivot.xz);
    const against = side.dot(crownWay).div(side.length().max(0.3)).mul(-0.55).add(1);
    const crownTurn = crownAngle.mul(hold.sub(base).div(tall.sub(base)).saturate()).mul(mix(1, tips.mul(against), pivot.w));
    const low = angle.mul(LOWER).mul(hold.div(knee).min(1));
    const high = angle.mul(1 - LOWER).mul(hold.sub(knee).div(tall.sub(knee)).saturate());
    return { tall, knee, hold, way, crownWay, crownTurn, low, high, pivot, stiff: shape.w };
  };

  return {
    add(id, { tall, knee, base, pivot = [0, 0, 0], leaves = false, limp = false }) {
      const k = id - first;
      if (k !== count || k >= MOST_PLANTS) throw new Error(`Plant ${id} does not follow the plant before it, or there are more than ${MOST_PLANTS}: add all plants one after the other in plants.js, or raise MOST_PLANTS.`);
      count++;
      array.set([tall, knee, base, limp ? 0 : 1, ...pivot, leaves ? 1 : 0], k * WIDTH + 8);
    },
    set(id, [x, z], [cx, cz]) {
      goal.set([x, z, cx, cz], (id - first) * 4);
      touched.add(id - first);
    },
    /** What the card draws now, so that a check sees the same bend as the eye. */
    drawn: (id) => [...array.subarray((id - first) * WIDTH, (id - first) * WIDTH + 4)],
    // Turned piece by piece along the stem and never pushed sideways, because a pushed tree grows longer.
    shape(was) {
      const { tall, knee, hold, way, crownWay, crownTurn, low, high, pivot, stiff } = read(was);
      const root = positionGeometry.add(vec3(0, tall.mul(0.5), 0));
      const crowned = leaned(root.sub(pivot.xyz), crownWay, crownTurn).add(pivot.xyz).toVar();
      const [below, above] = [hold.min(knee), hold.sub(knee).max(0)];
      const [a, b] = [low.mul(0.5), low.add(high.mul(0.5))];
      const [l, h] = [below.mul(sinc(a)), above.mul(sinc(high.mul(0.5)))];
      const out = l.mul(sin(a)).add(h.mul(sin(b)));
      const up = l.mul(cos(a)).add(h.mul(cos(b)));
      return leaned(crowned.sub(vec3(0, hold, 0)), way, low.add(high).mul(stiff)).add(vec3(way.x.mul(out), up.sub(tall.mul(0.5)), way.y.mul(out)));
    },
    turn(normal) {
      const { way, crownWay, crownTurn, low, high, stiff } = read(false);
      return leaned(leaned(normalize(normal), crownWay, crownTurn), way, low.add(high).mul(stiff));
    },
    show() {
      if (!touched.size && !moving.size) return;
      for (const k of new Set([...touched, ...moving])) {
        const at = k * WIDTH;
        array.copyWithin(at + 4, at, at + 4);
        array.set(goal.subarray(k * 4, k * 4 + 4), at);
      }
      buffer.needsUpdate = true;
      moving = touched;
      touched = new Set();
    },
    dump: () => goal.slice().buffer,
  };
}
