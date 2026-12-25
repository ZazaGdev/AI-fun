import { StorageBufferAttribute } from 'three/webgpu';
import { attribute, cos, float, mix, normalize, positionGeometry, select, sin, smoothstep, storage, uint, uniform, varying, vec2, vec3 } from 'three/tsl';
import { STREAMING } from './wood.js';

const MOST_PLANTS = 4096;
const WIDTH = 16;
// A little over one turn, so that rounding never carries the heading of a leaf over into the number of the next one.
export const LEAF_TURN = 6.3;
export const LEAVES = 24;
/** The share of the turn that the lower part of a stem takes, because a load pushes hardest there and above it little bends the wood. */
const LOWER = 0.72;

const sinc = (v) => { const q = v.mul(v); return q.mul(q).div(120).sub(q.div(6)).add(1); };

function leaned(v, way, angle) {
  const along = v.x.mul(way.x).add(v.z.mul(way.y));
  const moved = along.mul(cos(angle)).add(v.y.mul(sin(angle))).sub(along);
  return vec3(v.x.add(way.x.mul(moved)), v.y.mul(cos(angle)).sub(along.mul(sin(angle))), v.z.add(way.y.mul(moved)));
}

// Each leaf turns by its own way round to the blast, because a crown that turns as one stays a round rosette in a fast flow: leaves
// at the side swing round, those that face it fold over the top, and those that already point along it hardly move.
function streamed(point, way, { swing, pitch, narrow, leafWay }) {
  const off = leafWay.x.mul(point.z).sub(leafWay.y.mul(point.x)).mul(narrow);
  const v = vec3(point.x.add(leafWay.y.mul(off)), point.y, point.z.sub(leafWay.x.mul(off)));
  const along = v.x.mul(way.x).add(v.z.mul(way.y));
  const across = way.x.mul(v.z).sub(way.y.mul(v.x));
  const [a, b] = [along.mul(cos(swing)).sub(across.mul(sin(swing))), along.mul(sin(swing)).add(across.mul(cos(swing)))];
  const out = a.mul(cos(pitch)).add(v.y.mul(sin(pitch)));
  return vec3(way.x.mul(out).sub(way.y.mul(b)), v.y.mul(cos(pitch)).sub(a.mul(sin(pitch))), way.y.mul(out).add(way.x.mul(b)));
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
  const [now, before] = [uniform(0), uniform(0)];

  const read = (was) => {
    const at = attribute('piece', 'uint').sub(uint(first)).mul(WIDTH / 4);
    const [bend, shape, pivot] = [table.element(at.add(was ? 1 : 0)).toVar(), table.element(at.add(2)).toVar(), table.element(at.add(3)).toVar()];
    const hold = attribute('extra', 'vec4').w;
    const [tall, knee, base] = [shape.x, shape.y, shape.z];
    const [way, angle] = split(bend.xy);
    const [pulled, crownAngle] = split(bend.zw);
    // Never without a direction, because along a way of length 0 the leaves of a palm at rest all fall into one line.
    const crownWay = select(crownAngle.greaterThan(1e-4), pulled, vec2(1, 0)).toVar();
    const inCrown = hold.sub(base).div(tall.sub(base)).saturate();
    const crownTurn = crownAngle.mul(inCrown).mul(pivot.w.oneMinus());
    // By the leaf and not by the point, because leaflets that each turn by their own place spread into broad fans.
    const leaf = attribute('extra', 'vec4');
    const [t, number] = [leaf.x.negate().sub(1), leaf.y.floor()];
    const heading = leaf.y.fract().mul(LEAF_TURN);
    const leafWay = vec2(cos(heading), sin(heading)).toVar();
    const [toward, beside] = [leafWay.dot(crownWay).toVar(), crownWay.x.mul(leafWay.y).sub(crownWay.y.mul(leafWay.x)).toVar()];
    const share = crownAngle.div(STREAMING).mul(t.mul(0.35).add(1)).min(1.04).mul(smoothstep(-0.05, 0.42, t)).mul(inCrown).mul(pivot.w).toVar();
    const swing = beside.mul(-1.15).toVar();
    const facing = smoothstep(0, 1, toward.mul(cos(swing)).sub(beside.mul(sin(swing))).oneMinus().mul(0.5));
    const rises = number.mul(-1.75 / LEAVES).add(0.15).toVar();
    // Up with the lean of the stem, because leaves ride on the flow and do not dive along the slope of the stem.
    const goal = angle.mul(0.75).add(rises.mul(0.2)).add(0.05);
    // Leaves that hang down against the stem pass under the crown and the others over it, each by its shorter way round.
    const round = select(rises.lessThan(-0.75), float(-Math.PI), Math.PI).sub(rises).sub(goal);
    const beat = (was ? before : now).mul(8.3).add(number.mul(2.4)).sub(t.mul(2.6)).add(at.toFloat());
    const loose = share.mul(t).mul(0.11);
    const stream = {
      swing: share.mul(swing).add(sin(beat.mul(0.79)).mul(loose)).toVar(),
      pitch: share.mul(mix(rises.sub(goal), round, facing)).add(sin(beat).add(sin(beat.mul(1.83).add(1.7)).mul(0.5)).mul(loose)).toVar(),
      // Leaflets are pressed against their rib, so a leaf in the current is narrow.
      narrow: share.mul(0.6).toVar(), leafWay,
    };
    const low = angle.mul(LOWER).mul(hold.div(knee).min(1));
    const high = angle.mul(1 - LOWER).mul(hold.sub(knee).div(tall.sub(knee)).saturate());
    return { tall, knee, hold, way, crownWay, crownTurn, stream, low, high, pivot, stiff: shape.w };
  };

  // Element by element, because thousands of plants each picture made the copying of small arrays show in the frame time.
  const pass = (k) => {
    for (let j = 0; j < 4; j++) {
      array[k * WIDTH + 4 + j] = array[k * WIDTH + j];
      array[k * WIDTH + j] = goal[k * 4 + j];
    }
  };

  return {
    now, before,
    add(id, { tall, knee, base, pivot = [0, 0, 0], leaves = false, limp = false }) {
      const k = id - first;
      if (k !== count || k >= MOST_PLANTS) throw new Error(`Plant ${id} does not follow the plant before it, or there are more than ${MOST_PLANTS}: add all plants one after the other in plants.js, or raise MOST_PLANTS.`);
      count++;
      array.set([tall, knee, base, limp ? 0 : 1, ...pivot, leaves ? 1 : 0], k * WIDTH + 8);
    },
    set(id, [x, z], [cx, cz]) {
      const at = (id - first) * 4;
      goal[at] = x;
      goal[at + 1] = z;
      goal[at + 2] = cx;
      goal[at + 3] = cz;
      touched.add(id - first);
    },
    thrown: () => varying(table.element(attribute('piece', 'uint').sub(uint(first)).mul(WIDTH / 4)).zw.length()),
    /** What the card draws now, so that a check sees the same bend as the eye. */
    drawn: (id) => [...array.subarray((id - first) * WIDTH, (id - first) * WIDTH + 4)],
    // Turned piece by piece along the stem and never pushed sideways, because a pushed tree grows longer.
    shape(was) {
      const { tall, knee, hold, way, crownWay, crownTurn, stream, low, high, pivot, stiff } = read(was);
      const root = positionGeometry.add(vec3(0, tall.mul(0.5), 0));
      const from = root.sub(pivot.xyz).toVar();
      const crowned = mix(leaned(from, crownWay, crownTurn), streamed(from, crownWay, stream), pivot.w).add(pivot.xyz).toVar();
      const [below, above] = [hold.min(knee), hold.sub(knee).max(0)];
      const [a, b] = [low.mul(0.5), low.add(high.mul(0.5))];
      const [l, h] = [below.mul(sinc(a)), above.mul(sinc(high.mul(0.5)))];
      const out = l.mul(sin(a)).add(h.mul(sin(b)));
      const up = l.mul(cos(a)).add(h.mul(cos(b)));
      return leaned(crowned.sub(vec3(0, hold, 0)), way, low.add(high).mul(stiff)).add(vec3(way.x.mul(out), up.sub(tall.mul(0.5)), way.y.mul(out)));
    },
    turn(normal) {
      const { way, crownWay, crownTurn, stream, low, high, pivot, stiff } = read(false);
      const n = normalize(normal);
      return leaned(mix(leaned(n, crownWay, crownTurn), streamed(n, crownWay, stream), pivot.w), way, low.add(high).mul(stiff));
    },
    show() {
      if (!touched.size && !moving.size) return;
      for (const k of touched) pass(k);
      for (const k of moving) if (!touched.has(k)) pass(k);
      buffer.needsUpdate = true;
      moving = touched;
      touched = new Set();
    },
    dump: () => goal.slice().buffer,
  };
}
