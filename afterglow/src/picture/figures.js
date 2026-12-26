import { BatchedMesh, BufferAttribute, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { colourOf } from './build.js';
import { PALETTE } from './colours.js';
import { alongPath } from './fall.js';
import { fracture } from './fracture.js';
import { lifted } from './materials.js';
import { BREAKS, PARTS } from './parts.js';
import { piecesOf } from './pieces.js';
import { poseOf, raisedAt, remainingOf } from './pose.js';

const TURN = 9;
const MOST_BOTS = 8;
const WHOLE = 27;
const BITS = 10;

function dressed(geometry, inner = null) {
  const made = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  made.deleteAttribute('uv');
  const count = made.attributes.position.count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colourOf(inner?.[i] ? PALETTE.orangeInner : PALETTE.orange).toArray(colours, i * 3);
  made.setAttribute('color', new BufferAttribute(colours, 3));
  return made;
}

export function createShards() {
  const shards = {};
  Object.entries(BREAKS).forEach(([type, count], i) => {
    shards[type] = fracture(PARTS[type](), count, 71 + i);
  });
  return shards;
}

export function createFigures(level) {
  const shards = createShards();
  const wholes = Object.fromEntries(Object.entries(PARTS).map(([type, make]) => [type, dressed(make())]));
  const bitGeometries = Object.fromEntries(Object.entries(shards).map(([type, list]) => [type, list.map((shard) => dressed(shard.geometry, shard.inner))]));
  const all = [...Object.values(wholes), ...Object.values(bitGeometries).flat()];
  const vertices = all.reduce((sum, geometry) => sum + geometry.attributes.position.count, 0);
  const material = lifted(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 }), 0.2);
  const mesh = new BatchedMesh(MOST_BOTS * (WHOLE + BITS), vertices, 0, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.perObjectFrustumCulled = false;
  mesh.sortObjects = false;

  const ids = Object.fromEntries(Object.entries(wholes).map(([type, geometry]) => [type, mesh.addGeometry(geometry)]));
  const bitIds = Object.fromEntries(Object.entries(bitGeometries).map(([type, list]) => [type, list.map((geometry) => mesh.addGeometry(geometry))]));

  const types = poseOf({ x: 0, z: 0, facing: 0 }).parts.map((part) => part.type);
  const slots = Array.from({ length: MOST_BOTS }, () => ({
    whole: types.map((type) => mesh.addInstance(ids[type])),
    bits: Array.from({ length: BITS }, () => mesh.addInstance(ids.ball)),
    facing: null,
    at: 0,
    fallen: null,
    pieces: null,
  }));

  const matrix = new Matrix4();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const show = (id, value) => mesh.setVisibleAt(id, value);
  const place = (id, body, time) => {
    alongPath(body.path, time, position, quaternion);
    mesh.setMatrixAt(id, matrix.compose(position, quaternion, body.scale));
    show(id, true);
  };
  const hide = (slot) => {
    for (const id of slot.whole) show(id, false);
    for (const id of slot.bits) show(id, false);
  };

  return {
    mesh,
    shards,
    update(shown, history) {
      const { fight, time } = shown;
      const held = [];
      slots.forEach((slot, i) => {
        // Another fight, so nothing of the last one carries over.
        if (slot.stamp !== history.stamp) Object.assign(slot, { stamp: history.stamp, facing: null, fallen: null });
        const bot = fight.bots[i];
        const fall = history.falls.find((each) => each.bot === i);
        if (!bot || (!bot.alive && !fall)) {
          slot.facing = null;
          return hide(slot);
        }
        if (fall && time >= fall.time) {
          if (slot.fallen !== fall) {
            slot.fallen = fall;
            slot.pieces = piecesOf(fall, level, shards);
            slot.pieces.bits.forEach((_, k) => mesh.setGeometryIdAt(slot.bits[k], bitIds[slot.pieces.broken][k]));
          }
          const t = time - fall.time;
          slot.pieces.whole.forEach((body, k) => (body ? place(slot.whole[k], body, t) : show(slot.whole[k], false)));
          slot.bits.forEach((id, k) => (slot.pieces.bits[k] ? place(id, slot.pieces.bits[k], t) : show(id, false)));
          return;
        }
        const at = shown.bots[i] ?? bot;
        if (slot.facing === null || time < slot.at) slot.facing = bot.facing;
        else {
          const gap = Math.atan2(Math.sin(bot.facing - slot.facing), Math.cos(bot.facing - slot.facing));
          const most = TURN * (time - slot.at);
          slot.facing += Math.max(-most, Math.min(most, gap));
        }
        slot.at = time;
        const { parts, gun } = poseOf({
          x: at.x, z: at.z, facing: slot.facing,
          remaining: remainingOf(level, { ...bot, x: at.x, z: at.z }),
          raised: raisedAt(bot.state, time, history.aimed[i], history.fired[i]),
        });
        parts.forEach((part, k) => {
          mesh.setMatrixAt(slot.whole[k], part.matrix);
          show(slot.whole[k], true);
        });
        for (const id of slot.bits) show(id, false);
        held.push(gun);
      });
      return held;
    },
  };
}
