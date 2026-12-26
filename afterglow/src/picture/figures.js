import { BatchedMesh, BufferAttribute, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { totalOf } from '../sim/arrivals.js';
import { colourOf } from './build.js';
import { PALETTE } from './colours.js';
import { alongPath } from './fall.js';
import { fracture } from './fracture.js';
import { lifted } from './materials.js';
import { BREAKS, PARTS } from './parts.js';
import { piecesOf } from './pieces.js';
import { poseOf, raisedAt, remainingOf } from './pose.js';
import { trainAt } from './station/train-layout.js';

const TURN = 9;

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
    shards[type] = fracture(PARTS[type](true), count, 71 + i);
  });
  return shards;
}

// Faces instead of roundness for a part that flies on unbroken, or among the angular pieces it reads as a bean.
function faceted(geometry) {
  const made = dressed(geometry);
  made.computeVertexNormals();
  return made;
}

export function createFigures(level) {
  const most = totalOf(level);
  const shards = createShards();
  const wholes = Object.fromEntries(Object.entries(PARTS).map(([type, make]) => [type, dressed(make())]));
  const looses = Object.fromEntries(Object.entries(PARTS).map(([type, make]) => [type, faceted(make(true))]));
  const bitGeometries = Object.fromEntries(Object.entries(shards).map(([type, list]) => [type, list.map((shard) => dressed(shard.geometry, shard.inner))]));
  const all = [...Object.values(wholes), ...Object.values(looses), ...Object.values(bitGeometries).flat()];
  const vertices = all.reduce((sum, geometry) => sum + geometry.attributes.position.count, 0);
  const material = lifted(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 }), 0.2);
  const types = poseOf({ x: 0, z: 0, facing: 0 }).parts.map((part) => part.type);
  const perBot = types.reduce((sum, type) => sum + 2 + shards[type].length, 0);
  const mesh = new BatchedMesh(most * perBot, vertices, 0, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.perObjectFrustumCulled = false;
  mesh.sortObjects = false;

  const ids = Object.fromEntries(Object.entries(wholes).map(([type, geometry]) => [type, mesh.addGeometry(geometry)]));
  const looseIds = Object.fromEntries(Object.entries(looses).map(([type, geometry]) => [type, mesh.addGeometry(geometry)]));
  const bitIds = Object.fromEntries(Object.entries(bitGeometries).map(([type, list]) => [type, list.map((geometry) => mesh.addGeometry(geometry))]));

  const slots = Array.from({ length: most }, () => ({
    whole: types.map((type) => mesh.addInstance(ids[type])),
    loose: types.map((type) => mesh.addInstance(looseIds[type])),
    bits: types.map((type) => bitIds[type].map((id) => mesh.addInstance(id))),
    facing: null,
    at: 0,
    fallen: null,
    pieces: null,
  }));

  // Run once while the page starts, or the first fall of a game would pay for the engine compiling this and drop frames.
  piecesOf({ n: 0, bot: 0, x: 0, z: 0, facing: 0, at: [0, 1.3, 0], dir: [0, 0, -1], speed: 26 }, level, shards).advance(Infinity);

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
    for (const id of [...slot.whole, ...slot.loose]) show(id, false);
    for (const list of slot.bits) for (const id of list) show(id, false);
  };

  const stand = (slot, pose) => {
    const { parts, gun } = poseOf(pose);
    parts.forEach((part, k) => {
      mesh.setMatrixAt(slot.whole[k], part.matrix);
      show(slot.whole[k], true);
    });
    for (const id of slot.loose) show(id, false);
    for (const list of slot.bits) for (const id of list) show(id, false);
    return gun;
  };

  // As `enter` in src/sim/arrivals.js will make the bot when its turn comes, or it would jump then.
  const riding = (name, along) => {
    const { inside: [x, z], place } = level.doors[name];
    const [tx, tz] = level.places[place];
    return { x: x + along, z, facing: Math.atan2(-(tx - x), -(tz - z)) };
  };

  const knocks = [];

  return {
    mesh,
    shards,
    knocks,
    update(shown, history) {
      const { fight, time } = shown;
      const held = [];
      const riders = level.turn.kind === 'train' && fight.turnAt !== null && time >= fight.turnAt;
      const along = riders ? trainAt(level, time - fight.turnAt).along : null;
      slots.forEach((slot, i) => {
        // Another fight, so nothing of the last one carries over.
        if (slot.stamp !== history.stamp) Object.assign(slot, { stamp: history.stamp, facing: null, fallen: null });
        const bot = fight.bots[i];
        const fall = history.falls.find((each) => each.bot === i);
        const waiting = !bot && along !== null ? fight.waiting[i - fight.bots.length] : undefined;
        if (waiting) {
          slot.facing = null;
          return held.push(stand(slot, riding(waiting, along)));
        }
        if (!bot || (!bot.alive && !fall)) {
          slot.facing = null;
          return hide(slot);
        }
        if (fall && time >= fall.time) {
          if (slot.fallen !== fall) {
            slot.fallen = fall;
            slot.pieces = piecesOf(fall, level, shards);
          }
          const t = time - fall.time;
          slot.pieces.advance(t);
          slot.pieces.landings(t, (since, { x, y, z }, wood) => knocks.push({ fall: fall.n, time: fall.time + since, at: [x, y, z], wood }));
          for (const id of slot.whole) show(id, false);
          slot.pieces.whole.forEach((body, k) => (body && t < body.until ? place(slot.loose[k], body, t) : show(slot.loose[k], false)));
          slot.pieces.bits.forEach((list, k) => slot.bits[k].forEach((id, j) => (list[j] && t >= list[j].from ? place(id, list[j], t - list[j].from) : show(id, false))));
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
        held.push(stand(slot, {
          x: at.x, z: at.z, facing: slot.facing,
          remaining: remainingOf(level, { ...bot, x: at.x, z: at.z }),
          raised: raisedAt(bot.state, time, history.aimed[i], history.fired[i]),
        }));
      });
      return held;
    },
  };
}
