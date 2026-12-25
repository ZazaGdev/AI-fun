import { BufferAttribute, BufferGeometry, CylinderGeometry, InstancedInterleavedBuffer, Quaternion, Sphere, SphereGeometry, TorusGeometry, Vector3 } from 'three/webgpu';
import { attribute, varying } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SQUARES, THICK } from '../field/layout.js';
import { hash } from '../field/noise.js';
import { POSE, turned } from '../field/sod-pose.js';
import { clockBefore } from '../picture/frame.js';
import { HEIGHT, LENGTH, STEP, createCloth, lay, step } from './cloth.js';
import { FINE_POINTS, clothCoords, clothIndex, framesOf, refine } from './cloth-mesh.js';
import { EYE_HEIGHTS, ROD, fallenShare, flagAt, eyeletsOf } from './flag-pose.js';
import { clothMaterial, rodMaterial } from './flag-look.js';
import { instanced, meshOf, moving } from './instances.js';
import { blowRod } from '../blast/lean.js';

// Long enough for a cloth started afresh to find its shape.
const SETTLE = 0.8;
const ABOVE_TURF = 0.022;

function part(geometry, kind) {
  geometry.deleteAttribute('uv');
  geometry.setAttribute('aPart', new BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(kind), 1));
  return geometry;
}

function rodGeometry() {
  const rod = new CylinderGeometry(ROD.radius, ROD.radius, ROD.long, 10, 6).translate(0, ROD.long / 2, 0);
  const ball = new SphereGeometry(0.0145, 14, 10).translate(0, ROD.long + 0.01, 0);
  const ties = EYE_HEIGHTS.map((height) => part(new TorusGeometry(0.0076, 0.0022, 6, 14).rotateX(Math.PI / 2).translate(0, height, 0), 2));
  return mergeGeometries([part(rod, 0), part(ball, 1), ...ties]);
}

function rods(library) {
  const rows = moving(['sLook']);
  const geometry = instanced(rodGeometry(), rows.attributes);
  // The size travels with the place, because a flag that is pulled out shrinks.
  const place = (at, turn) => {
    const where = attribute(at, 'vec4');
    return turned(attribute('position', 'vec3').mul(where.w), attribute(turn, 'vec4')).add(where.xyz);
  };
  const material = rodMaterial(library, {
    position: place('sAt', 'sTurn'),
    before: place('sAtBefore', 'sTurnBefore'),
    normal: turned(varying(attribute('normal', 'vec3')), varying(attribute('sTurn', 'vec4'))),
  });
  return { rows, geometry, mesh: meshOf(geometry, material) };
}

function cloths() {
  const geometry = new BufferGeometry();
  const make = (size) => new BufferAttribute(new Float32Array(SQUARES * FINE_POINTS * size), size);
  const buffers = { position: make(3), aBefore: make(3), normal: make(3), aTangent: make(3), aCloth: make(4), aFold: make(1) };
  for (const [name, buffer] of Object.entries(buffers)) geometry.setAttribute(name, buffer);
  geometry.setIndex(clothIndex(SQUARES));
  geometry.boundingSphere = new Sphere(new Vector3(), 12);
  const seeds = new Array(SQUARES).fill(null);
  return {
    buffers,
    geometry,
    mesh: meshOf(geometry, clothMaterial()),
    coords(slot, seed) {
      if (seeds[slot] === seed) return false;
      seeds[slot] = seed;
      COORDS.forEach(([u, v], k) => buffers.aCloth.array.set([u, v, seed, 0], (slot * FINE_POINTS + k) * 4));
      return true;
    },
  };
}

const COORDS = clothCoords();

// The pleats that pull from each eyelet stand still on the cloth, so they are worked out once.
const PLEATS = Float32Array.from(COORDS, ([u, v]) => [-1, 1].reduce((sum, eye) => {
  const across = v - eye * (HEIGHT / 2);
  return sum + Math.sin(Math.atan2(across, u) * 11 + eye) * Math.exp(-Math.hypot(u, across) / 0.055) * Math.min(1, u / 0.02);
}, 0));
const SHARE = Float32Array.from(COORDS, ([u]) => (u / LENGTH) ** 0.8);

// Folds too small for points so far apart to make, run along the cloth from the rod to the tip and only drawn.
function ripple(fine, normals, fold, state, ground, still) {
  const time = state.cloth.time;
  for (let k = 0; k < FINE_POINTS; k++) {
    const [u, v] = COORDS[k];
    const share = SHARE[k] * (1 - still);
    const wide = Math.sin(2 * Math.PI * (u / 0.125 - time * 2.8) + v * 13 + state.phase);
    const fine2 = Math.sin(2 * Math.PI * (u / 0.07 - time * 4.1) - v * 26 + state.phase * 1.7);
    const by = share * (0.017 * wide + 0.0055 * fine2) + 0.006 * PLEATS[k];
    fold[k] = Math.max(-1, Math.min(1, share * (wide + 0.3 * fine2) + 0.8 * PLEATS[k]));
    const at = k * 3;
    fine[at] += normals[at] * by;
    fine[at + 1] = Math.max(ground, fine[at + 1] + normals[at + 1] * by);
    fine[at + 2] += normals[at + 2] * by;
  }
}

export function createFlags(scene, library) {
  const rod = rods(library);
  const cloth = cloths();
  scene.add(rod.mesh, cloth.mesh);

  const states = new Map();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const low = [0, 0, 0];
  const high = [0, 0, 0];

  let blasts = [];
  let flagged = [];
  function rodAt(seed, square, entry, time, top) {
    const size = flagAt(seed, square, entry, time, top, position, quaternion);
    if (size && blasts.length) blowRod(seed, square, flagged, blasts, time, position, quaternion);
    return size;
  }

  // Every step takes the rod where it was then, so that the cloth is dragged by it as it falls in.
  function follow(state, seed, square, entry, now, top) {
    if (!state.cloth) {
      state.cloth = createCloth();
      const start = Math.max(entry.from, now - SETTLE);
      rodAt(seed, square, entry, start, top);
      eyeletsOf(position, quaternion, low, high);
      lay(state.cloth, low, high, start);
    }
    while (state.cloth.time + STEP <= now + 1e-9) {
      const time = state.cloth.time + STEP;
      if (!rodAt(seed, square, entry, time, top)) break;
      eyeletsOf(position, quaternion, low, high);
      step(state.cloth, low, high, top + ABOVE_TURF, state.phase, fallenShare(entry, time) * 0.75);
    }
  }

  function draw(state, slot, foot, size, ground, still) {
    const from = slot * FINE_POINTS * 3;
    const { position: at, aBefore, normal, aTangent } = cloth.buffers;
    const fine = at.array.subarray(from, from + FINE_POINTS * 3);
    refine(state.cloth.at, fine);
    framesOf(fine, normal.array.subarray(from), aTangent.array.subarray(from));
    ripple(fine, normal.array.subarray(from), cloth.buffers.aFold.array.subarray(slot * FINE_POINTS), state, ground, still);
    if (size < 1) for (let k = 0; k < fine.length; k++) fine[k] = foot.getComponent(k % 3) + (fine[k] - foot.getComponent(k % 3)) * size;
    framesOf(fine, normal.array.subarray(from), aTangent.array.subarray(from));
    aBefore.array.set(state.drawn ?? fine, from);
    state.drawn ??= new Float32Array(FINE_POINTS * 3);
    state.drawn.set(fine);
  }

  function show(count) {
    rod.geometry.instanceCount = count;
    cloth.geometry.setDrawRange(0, count * (cloth.geometry.index.count / SQUARES));
    rod.mesh.visible = cloth.mesh.visible = count > 0;
  }

  function upload(count, coordsChanged) {
    rod.rows.buffer.needsUpdate = true;
    for (const [name, buffer] of Object.entries(cloth.buffers)) {
      if (name === 'aCloth' && !coordsChanged) continue;
      buffer.clearUpdateRanges();
      if (name !== 'aCloth') buffer.addUpdateRange(0, count * FINE_POINTS * buffer.itemSize);
      buffer.needsUpdate = true;
    }
  }

  function update(stage, poses) {
    const { board, flags, now } = stage;
    blasts = stage.blasts ?? [];
    flagged = [...flags.keys()];
    const before = clockBefore.value;
    let slot = 0;
    let coordsChanged = false;
    for (const [square, entry] of flags) {
      const top = poses[square * POSE + 1] + THICK / 2;
      const seed = board.seed;
      if (!flagAt(seed, square, entry, now, top, position, quaternion)) continue;
      let state = states.get(square);
      if (state?.entry !== entry || state.seed !== seed || state.cloth.time > now || now - state.cloth.time > SETTLE) {
        state = { entry, seed, phase: hash(seed, square, 87) * 20 };
        states.set(square, state);
      }
      follow(state, seed, square, entry, now, top);

      const size = rodAt(seed, square, entry, now, top);
      const { array } = rod.rows.buffer;
      array.set([position.x, position.y, position.z, size], rod.rows.at('sAt', slot));
      quaternion.toArray(array, rod.rows.at('sTurn', slot));
      const foot = position.clone();
      const was = rodAt(seed, square, entry, before, top);
      if (was) {
        array.set([position.x, position.y, position.z, was], rod.rows.at('sAtBefore', slot));
        quaternion.toArray(array, rod.rows.at('sTurnBefore', slot));
      } else {
        array.copyWithin(rod.rows.at('sAtBefore', slot), rod.rows.at('sAt', slot), rod.rows.at('sAt', slot) + 4);
        array.copyWithin(rod.rows.at('sTurnBefore', slot), rod.rows.at('sTurn', slot), rod.rows.at('sTurn', slot) + 4);
      }
      coordsChanged = cloth.coords(slot, hash(seed, square, 88)) || coordsChanged;
      draw(state, slot, foot, size, top + ABOVE_TURF, fallenShare(entry, now));
      slot++;
    }
    for (const square of states.keys()) if (!flags.has(square)) states.delete(square);
    show(slot);
    if (slot) upload(slot, coordsChanged);
  }

  return {
    update,
    // Drawn for one picture at loading, because a material's first drawing stops the game for a sixth of a second.
    warm() {
      update({ board: { seed: 1 }, flags: new Map([[40, { from: -10 }]]), now: 0 }, new Float32Array(SQUARES * POSE));
    },
  };
}
