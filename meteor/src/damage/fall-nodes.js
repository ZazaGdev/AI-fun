// The card's reading of the baked fall. It does what poseAt of fall-file.js does, so a change to either has to be made
// in both, and the page check `falling` reads the one against the other.
import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, If, Loop, cross, dot, float, instanceIndex, max, min, mix, normalize, select, sqrt, storage, uint, vec3, vec4 } from 'three/tsl';
import { BLOCK_ID, GRID, HALF_G, KEY_WORDS, MIDDLE, RATE, STEP } from './fall-file.js';

export const MOST_BLOCKS = 32768;
const ROWS = 3;
const NEVER = 1e9;

export const turned = (v, q) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

function readKey(words, at) {
  const a = words.element(at).toVar();
  const b = words.element(at.add(uint(1))).toVar();
  const c = words.element(at.add(uint(2))).toVar();
  const way = vec3(float(a.shiftRight(uint(16))), float(b.bitAnd(uint(0xffff))), float(b.shiftRight(uint(16)))).sub(MIDDLE).div(GRID).toVar();
  const part = (shift) => float(c.shiftRight(uint(shift)).bitAnd(uint(1023)));
  const rest = vec3(part(2), part(12), part(22)).sub(511).mul(STEP).toVar();
  const left = float(c.bitAnd(uint(3))).toVar();
  const r = sqrt(max(0, float(1).sub(dot(rest, rest)))).toVar();
  const turn = select(left.lessThan(0.5), vec4(r, rest.x, rest.y, rest.z), select(left.lessThan(1.5), vec4(rest.x, r, rest.y, rest.z), select(left.lessThan(2.5), vec4(rest.x, rest.y, r, rest.z), vec4(rest.x, rest.y, rest.z, r)))).toVar();
  return { way, turn, bend: float(a.shiftRight(uint(14)).bitAnd(uint(3))).div(3) };
}

function passOf(time, out, words, table, keysAt, count) {
  return Fn(() => {
    const row = instanceIndex.mul(ROWS).toVar();
    const span = table.element(row).toVar();
    const rider = table.element(row.add(1)).toVar();
    const slot = uint(table.element(row.add(2)).x).toVar();
    const at = time.mul(RATE).toVar();
    const wordOf = (k) => uint(keysAt).add(k.mul(uint(KEY_WORDS)));
    const timeOf = (k) => float(words.element(wordOf(k)).bitAnd(uint(0x3fff)));
    const first = uint(span.x).toVar();
    const many = uint(span.y).toVar();
    // A thing with a host stands where the host carries it until its own first key, for good if it has none.
    const riding = span.w.greaterThanEqual(0).and(many.equal(uint(0)).or(at.lessThanEqual(timeOf(first)))).toVar();
    If(riding, () => {
      first.assign(uint(span.z));
      many.assign(uint(span.w));
    });
    const way = vec3(0).toVar();
    const turn = vec4(0, 0, 0, 1).toVar();
    If(many.greaterThan(uint(0)).and(at.greaterThan(timeOf(first))), () => {
      const low = first.toVar();
      const high = first.add(many).sub(uint(1)).toVar();
      // Ten halvings are enough for the most keys a row of the file can count.
      Loop(10, () => {
        If(high.sub(low).greaterThan(uint(1)), () => {
          const mid = low.add(high).shiftRight(uint(1)).toVar();
          If(timeOf(mid).lessThanEqual(at), () => { low.assign(mid); }).Else(() => { high.assign(mid); });
        });
      });
      const from = timeOf(low).toVar();
      const to = timeOf(high).toVar();
      // Past the last key, and with one key alone, this comes out as that key.
      const t = min(at, to).toVar();
      const u = t.sub(from).div(max(1, to.sub(from))).toVar();
      const a = readKey(words, wordOf(low));
      const b = readKey(words, wordOf(high));
      way.assign(mix(a.way, b.way, u));
      way.y.addAssign(a.bend.mul(HALF_G).mul(t.sub(from)).mul(to.sub(t)).div(RATE * RATE));
      const side = select(dot(a.turn, b.turn).lessThan(0), -1, 1);
      turn.assign(normalize(mix(a.turn, b.turn.mul(side), u)));
    });
    If(riding, () => { way.addAssign(turned(rider.xyz, turn).sub(rider.xyz)); });
    const to = slot.mul(uint(2)).toVar();
    out.element(to).assign(vec4(way, select(time.greaterThan(rider.w), 1, 0)));
    out.element(to.add(uint(1))).assign(turn);
  })().compute(count);
}

/**
 * The places and turns of all that the baked fall moves, worked out on the card into one buffer for the picture and one
 * for the picture before. A part is read by its id, block `n` by `blockSlot(n)`; before `load` nothing moves.
 */
export function createFallNodes(most) {
  const size = most + MOST_BLOCKS;
  // All zeros, which the vertices read as no way and no turn.
  const made = () => new StorageBufferAttribute(new Float32Array(size * 8), 4);
  const buffers = [made(), made()];
  const [now, was] = buffers.map((buffer) => {
    const read = storage(buffer, 'vec4', size * 2).toReadOnly();
    return (slot) => {
      const at = slot.mul(2);
      const way = read.element(at);
      return { way: way.xyz, burst: way.w.greaterThan(0.5), turn: read.element(at.add(1)) };
    };
  });
  let passes = null;
  let seen = null;
  const blockSlot = (n) => most + n;

  return {
    now, was, blockSlot,
    // `burstAt` gives for a part with a host or none the time at which its glass bursts, or undefined for no glass.
    load(words, baked, strike, burstAt) {
      if (baked.blocks.length > MOST_BLOCKS) throw new Error(`The fall file has ${baked.blocks.length} blocks: raise MOST_BLOCKS in src/damage/fall-nodes.js.`);
      const table = new Float32Array(baked.bodies.size * ROWS * 4);
      let k = 0;
      for (const [id, { home, first, count, host = null }] of baked.bodies) {
        const on = host === null ? null : baked.bodies.get(host);
        table[k] = first;
        table[k + 1] = count;
        table[k + 2] = on ? on.first : 0;
        table[k + 3] = on ? on.count : -1;
        if (on) for (let n = 0; n < 3; n++) table[k + 4 + n] = home[n] - on.home[n];
        table[k + 7] = burstAt(id, host) ?? NEVER;
        table[k + 8] = id >= BLOCK_ID ? blockSlot(id - BLOCK_ID) : id;
        k += ROWS * 4;
      }
      const keysAt = baked.keys.byteOffset / 4;
      const file = storage(new StorageBufferAttribute(words, 1), 'uint', words.length).toReadOnly();
      const rows = storage(new StorageBufferAttribute(table, 4), 'vec4', table.length / 4).toReadOnly();
      passes = [strike.since, strike.was].map((time, n) => passOf(time, storage(buffers[n], 'vec4', size * 2), file, rows, keysAt, baked.bodies.size));
    },
    // Only when a time has changed, or a paused scene would work out the same poses for every picture.
    update(renderer, strike) {
      const [since, before] = [strike.since.value, strike.was.value];
      if (!passes || (seen && seen[0] === since && seen[1] === before)) return;
      seen = [since, before];
      renderer.compute(passes);
    },
    // Only for the page check that holds the card's reading of the file to poseAt. Eight numbers a slot: way, burst, turn.
    async read(renderer, strike, since, before) {
      const held = [strike.since.value, strike.was.value];
      [strike.since.value, strike.was.value] = [since, before];
      renderer.compute(passes);
      // Both copies are asked for before the first wait, so that no picture drawn meanwhile can come between.
      const asked = buffers.map((buffer) => renderer.getArrayBufferAsync(buffer));
      [strike.since.value, strike.was.value] = held;
      seen = null;
      const got = await Promise.all(asked);
      return got.map((bytes) => new Float32Array(bytes));
    },
  };
}
