import { Mesh, StorageBufferAttribute, Vector3 } from 'three/webgpu';
import {
  Fn, attribute, normalize, positionGeometry, positionPrevious, select, storage, varying, vec3,
} from 'three/tsl';
import { createFallNodes, turned } from '../damage/fall-nodes.js';

export const MOST_PIECES = 65536;
export const [GONE, BROKEN, WHOLE] = [0, 0.5, 1];
// The paths of damage/falling.js. Held here, because that file reaches this one through the materials.
export const [STRIDE, CRACK, SETTLE, TREMBLE] = [16, 0.1, 0.35, 55];

export function slab([nx, nz], slope, long, across, thick) {
  const angle = Math.atan(slope);
  const [s, c] = [Math.sin(angle / 2), Math.cos(angle / 2)];
  const deep = across * Math.hypot(1, slope);
  const up = [nx * Math.sin(angle), Math.cos(angle), nz * Math.sin(angle)];
  return { turn: [nz * s, 0, -nx * s, c], size: nx ? [deep, thick, long] : [long, thick, deep], by: up.map((v) => v * -thick / 2) };
}

// Vertices read their place from a buffer by piece id, because thousands of separate meshes would cost a draw call each.
export function createPieces() {
  const list = [];
  const make = () => new StorageBufferAttribute(new Float32Array(MOST_PIECES * 8), 4);
  const [now, before, rest] = [make(), make(), make()];
  const node = (buffer) => storage(buffer, 'vec4', MOST_PIECES * 2).toReadOnly();
  const [nowAt, beforeAt, restAt] = [now, before, rest].map(node);
  const fall = createFallNodes(MOST_PIECES);
  const drawn = new Float32Array(MOST_PIECES * 8);
  let touched = new Set();
  let moving = new Set();
  const soiled = new Set();

  const write = (id, [x, y, z], [a, b, c, d], state) => {
    now.array.set([x, y, z, state, a, b, c, d], id * 8);
    touched.add(id);
  };
  const known = (id) => {
    if (!list[id]) throw new Error(`There is no piece ${id}: use an id from pieces.list, which has ${list.length} entries.`);
    return list[id];
  };

  return {
    list,
    fall,
    // `lay` is the slab a sloping piece really is, because its upright box is up to 3 m high and a falling roof would rest on air.
    add({ kind, at, size, mass = 0, building = -1, yaw = 0, turn = null, state = WHOLE, lay = null }) {
      const id = list.length;
      if (id >= MOST_PIECES) throw new Error(`More than ${MOST_PIECES} pieces: raise MOST_PIECES in pieces.js.`);
      const quaternion = turn ?? [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
      list.push({ id, kind, at, size, mass, building, turn: quaternion, state, lay, group: null });
      for (const buffer of [now, before]) buffer.array.set([...at, state, ...quaternion], id * 8);
      rest.array.set([...at, state, 1, 1, 1, 0], id * 8);
      drawn.set([...at, state, ...quaternion], id * 8);
      return id;
    },
    // Only while loading, before anything has been drawn or moved.
    reshape(id, at, size, mass) {
      Object.assign(known(id), { at, size, mass });
      for (const array of [now.array, before.array, rest.array, drawn]) array.set(at, id * 8);
    },
    tint(id, color) {
      known(id).tint = color;
      rest.array.set(color, id * 8 + 4);
    },
    mark(id, value) {
      known(id);
      rest.array[id * 8 + 3] = value;
    },
    // Kept with the piece and not read from the dust map, because a thrown part takes its dirt along.
    soil(id, amount) {
      const k = id * 8 + 7;
      if (Math.abs(rest.array[k] - amount) < 0.02) return;
      rest.array[k] = amount;
      rest.addUpdateRange(k, 1);
      rest.needsUpdate = true;
      if (amount) soiled.add(id);
    },
    of: (building, kind) => list.filter((p) => p.building === building && (!kind || p.kind === kind)),
    place(id, at, turn, state = now.array[id * 8 + 3]) {
      known(id).group?.forEach((mesh) => { mesh.frustumCulled = false; });
      write(id, at, turn, state);
    },
    where: (id) => ({ at: [...now.array.subarray(id * 8, id * 8 + 3)], turn: [...now.array.subarray(id * 8 + 4, id * 8 + 8)], state: now.array[id * 8 + 3] }),
    setState(id, state) {
      known(id);
      now.array[id * 8 + 3] = state;
      touched.add(id);
    },
    restart() {
      for (const id of soiled) this.soil(id, 0);
      soiled.clear();
      for (const p of list) {
        const k = p.id * 8;
        if ([...p.at, p.state, ...p.turn].every((v, i) => Math.fround(v) === now.array[k + i])) continue;
        p.group?.forEach((mesh) => { mesh.frustumCulled = true; });
        write(p.id, p.at, p.turn, p.state);
      }
    },
    dump() {
      const all = new Float32Array(list.length * 16);
      all.set(now.array.subarray(0, list.length * 8));
      all.set(rest.array.subarray(0, list.length * 8), list.length * 8);
      return all.buffer;
    },
    show() {
      if (!touched.size && !moving.size) return;
      for (const id of new Set([...touched, ...moving])) {
        const k = id * 8;
        before.array.set(drawn.subarray(k, k + 8), k);
        drawn.set(now.array.subarray(k, k + 8), k);
        for (const buffer of [now, before]) buffer.addUpdateRange(k, 8);
      }
      now.needsUpdate = true;
      before.needsUpdate = true;
      moving = touched;
      touched = new Set();
    },
    nodes(strike = null, { glass = false } = {}) {
      const id = attribute('piece', 'uint').mul(2).toVar();
      const number = attribute('piece', 'uint');
      const from = nowAt.element(id).toVar();
      const turn = nowAt.element(id.add(1)).toVar();
      const base = restAt.element(id);
      const [fallen, fell] = strike ? [fall.now(number), fall.was(number)] : [];
      const along = strike ? (v) => turned(turned(v, turn), fallen.turn) : (v) => turned(v, turn);
      const moved = (v, q, at, pose) => (pose ? turned(turned(v, q), pose.turn).add(at).add(pose.way) : turned(v, q).add(at));
      return {
        fixed: { home: base.xyz, mark: base.w, held: restAt.element(id.add(1)).xyz },
        state: varying(from.w), root: from.xyz, rest: varying(positionGeometry.add(base.xyz)),
        // A shard of a wall brings the number of its house, or each would be read at its own place in the texture.
        seed: varying(select(restAt.element(id.add(1)).z.lessThan(-4), restAt.element(id.add(1)).x, base.xyz.dot(vec3(0.371, 0.713, 0.527)).fract())),
        soil: varying(restAt.element(id.add(1)).w), high: varying(positionGeometry.y),
        tint: varying(restAt.element(id.add(1)).xyz), turned: along,
        normal: varying(along(normalize(attribute('normal', 'vec4').xyz))),
        shade: varying(attribute('normal', 'vec4').w),
        position: (sway = (p) => p, shape = () => positionGeometry) => Fn((_, builder) => {
          if (builder.needsPreviousData()) {
            const was = beforeAt.element(id).toVar();
            positionPrevious.assign(sway(moved(shape(true), beforeAt.element(id.add(1)), was.xyz, fell), true));
          }
          // Glass is burst by the front and its frame, which the solid material draws under the same number, flies on alone.
          const shown = glass && strike ? from.w.greaterThan(0.01).and(fallen.burst.not()) : from.w.greaterThan(0.01);
          return select(shown, sway(moved(shape(false), turn, from.xyz, fallen), false), vec3(0, -900, 0));
        })(),
      };
    },
  };
}

export function createHerd(pieces, { near, far = null, materials, change = 45, reach = 600, shadow = true, order = 0 }) {
  const ids = [];
  const at = new Vector3();
  const sets = [near, far].map((shape) => shape && shape.map((geometry, i) => {
    const mesh = new Mesh(geometry, materials[i]);
    Object.assign(mesh, { frustumCulled: false, castShadow: shadow && !materials[i].transparent, receiveShadow: true, renderOrder: order });
    return mesh;
  }));
  const fill = (set, chosen) => set?.forEach((mesh) => {
    mesh.visible = chosen.length > 0;
    mesh.geometry.instanceCount = chosen.length;
    const list = mesh.geometry.getAttribute('piece');
    if (chosen.length === list.last?.length && chosen.every((id, i) => id === list.last[i])) return;
    list.last = chosen;
    list.array.set(chosen);
    list.needsUpdate = true;
  });
  return {
    ids, meshes: sets.flat().filter(Boolean),
    add: (piece) => { ids.push(pieces.add(piece)); return ids.at(-1); },
    ready(attributeOf) { for (const set of sets) set?.forEach((mesh) => { mesh.geometry.setAttribute('piece', attributeOf(ids)); }); },
    update(camera, forward) {
      const [close, away] = [[], []];
      for (const id of ids) {
        const { at: place } = pieces.where(id);
        at.set(...place).sub(camera.position);
        const distance = at.length();
        const size = Math.max(...pieces.list[id].size);
        // Kept for some way behind the eye, because their shadows still fall into the picture.
        if (distance > reach || (distance > 40 + size && at.dot(forward) < -size - 20)) continue;
        (distance < change || !far ? close : away).push(id);
      }
      fill(sets[0], close);
      fill(sets[1], away);
    },
  };
}
