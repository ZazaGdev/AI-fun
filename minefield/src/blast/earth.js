import { InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraViewMatrix, cos, dot, exp, float, fract, length, mix, mx_noise_float, normalize, sin, smoothstep, step, varying, vec3, vec4 } from 'three/tsl';
import { finish } from '../field/crumbs.js';
import { turned } from '../field/sod-pose.js';
import { craterHere, earthAt } from '../field/soil.js';
import { clockBefore, clockNow, sunWorld } from '../picture/frame.js';
import { EMPTIED, craterAt } from './crater.js';
import { CLODS, CRUMBS, HOP_AGAIN, STEELS, STRIDE, TUFTED, createJob, groundFor } from './earth-path.js';
import { clodShape, crumbShape, steelShape, tuftShape } from './earth-shapes.js';
import { GRAVITY } from './script.js';

export const MOST_BLASTS = 10;
const PER_PICTURE = 220;
const whole = () => 1;
const EACH = { crumbs: CRUMBS, clods: CLODS, tufts: TUFTED, steel: STEELS };

function room(kind, base) {
  const buffer = new InstancedInterleavedBuffer(new Float32Array(MOST_BLASTS * EACH[kind] * STRIDE), STRIDE);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(base.index);
  for (const [name, values] of Object.entries(base.attributes)) geometry.setAttribute(name, values);
  for (let i = 0; i < 5; i++) geometry.setAttribute(`e${i}`, new InterleavedBufferAttribute(buffer, 4, i * 4));
  geometry.boundingSphere = new Sphere(new Vector3(), 12);
  geometry.instanceCount = 0;
  return { geometry, buffer };
}

function flightOf() {
  const start = attribute('e0', 'vec4');
  const velocity = attribute('e1', 'vec4');
  const struck = attribute('e2', 'vec4');
  const hopping = attribute('e3', 'vec4');
  const look = attribute('e4', 'vec4');
  const drag = velocity.w.max(0.001);
  const terminal = float(-GRAVITY).div(drag);

  const vy = hopping.y.sub(hopping.w.mul(GRAVITY)).abs().mul(HOP_AGAIN.up);
  const long = vy.mul(2 / GRAVITY);
  const stillAt = struck.w.add(hopping.w).add(long);

  return {
    start,
    look,
    stillAt,
    hopping,
    at(clock) {
      const time = clock.sub(start.w).max(0);
      const kept = exp(time.mul(drag).negate());
      const share = kept.oneMinus().div(drag);
      const air = start.xyz.add(vec3(velocity.x.mul(share), terminal.mul(time).add(velocity.y.sub(terminal).mul(share)), velocity.z.mul(share)));
      const airSpeed = velocity.xyz.mul(kept).add(vec3(0, terminal.mul(kept.oneMinus()), 0));

      const after = time.sub(struck.w).max(0);
      const first = after.min(hopping.w);
      const hop = struck.xyz.add(hopping.xyz.mul(first)).sub(vec3(0, first.mul(first).mul(GRAVITY / 2), 0));
      const hopSpeed = hopping.xyz.sub(vec3(0, first.mul(GRAVITY), 0));
      const inSecond = step(hopping.w, after);
      const second = after.sub(hopping.w).clamp(0, long);
      const again = vec3(hopping.x.mul(second).mul(HOP_AGAIN.across), vy.mul(second).sub(second.mul(second).mul(GRAVITY / 2)), hopping.z.mul(second).mul(HOP_AGAIN.across));
      const secondSpeed = vec3(hopping.x.mul(HOP_AGAIN.across), vy.sub(second.mul(GRAVITY)), hopping.z.mul(HOP_AGAIN.across));

      const flying = step(time, struck.w);
      const stopped = step(stillAt, time);
      return {
        time,
        where: mix(hop.add(again.mul(inSecond)), air, flying),
        speed: mix(mix(hopSpeed, secondSpeed, inSecond).mul(stopped.oneMinus()), airSpeed, flying),
      };
    },
  };
}

// Each lump its own flat, long or cube-like shape, because one shape over and over is read as beads.
function lumpy(local, spin, stretch) {
  const own = fract(spin.mul(vec3(13.73, 7.31, 3.17)));
  return local.mul(own.mul(stretch).add(float(1).sub(stretch.mul(0.5))));
}

function turning(flight, time) {
  const spin = flight.look.z;
  const yaw = spin.mul(37);
  const lying = vec4(0, sin(yaw.mul(0.5)), 0, cos(yaw.mul(0.5)));
  const axis = normalize(vec3(cos(yaw.mul(3)).mul(0.8), 0.55, sin(yaw.mul(3)).mul(0.8)));
  const half = flight.stillAt.sub(time).max(0).mul(spin).mul(0.5);
  const tumble = vec4(axis.mul(sin(half)), cos(half));
  return (vector) => turned(turned(vector, lying), tumble);
}

// Because a crumb that leaves at 8 m/s moves over several of its own lengths while a camera's shutter is open.
function smeared(offset, speed, size, blur) {
  const rate = length(speed);
  const fast = smoothstep(1.5, 4.5, rate);
  const way = speed.div(rate.max(0.001));
  const along = dot(offset, way).div(size.max(0.001)).clamp(-1, 1);
  const thinned = offset.mul(mix(float(1), float(0.86), fast));
  return thinned.add(way.mul(along.mul(rate.div(120)).mul(fast).mul(0.5 * blur)));
}

// Earth that already lies on the soil takes the craters that are dug after it landed; earlier ones are in its path.
function laterCraters(flight, where) {
  const landed = flight.start.w.add(flight.stillAt);
  const onSoil = step(0, flight.look.w);
  const dug = craterHere(where.xz, clockNow, landed).x.mul(onSoil);
  return { kept: step(EMPTIED, dug), lift: vec3(0, dug, 0) };
}

function material(geometry, library, { grit, blur, stretch }) {
  const flight = flightOf();
  const local = attribute('position', 'vec3');
  const facing = attribute('normal', 'vec3');
  const spin = flight.look.z;
  const size = flight.look.x;

  const rest = flight.at(flight.start.w.add(flight.stillAt));
  const later = laterCraters(flight, rest.where);
  const place = (clock) => {
    const now = flight.at(clock);
    const shown = step(flight.start.w, clock).mul(later.kept);
    const turn = turning(flight, now.time);
    const offset = turn(lumpy(local, spin, float(stretch))).mul(size.mul(shown));
    // Because fine earth on grass falls between the blades, and on their tips it reads as pellets laid out.
    const sunk = step(flight.look.w, -0.5).mul(step(size, 0.0062)).mul(step(flight.stillAt, now.time)).mul(-0.03);
    return now.where.add(smeared(offset, now.speed, size, blur)).add(later.lift).add(vec3(0, sunk, 0));
  };

  const turnedRest = turning(flight, flight.stillAt);
  // The pictures are taken where it comes to rest, so that they do not swim over it in flight and match the soil there.
  const at = varying(rest.where.add(turnedRest(lumpy(local, spin, float(stretch))).mul(size)));
  const broken = varying(attribute('aBroken', 'float'));
  const lying = varying(turnedRest(facing));
  const tone = varying(fract(spin.mul(5.91)));
  const damp = varying(flight.look.y);
  const depth = varying(fract(spin.mul(2.37)));
  const earth = earthAt(library, at, normalize(lying), vec3(damp.add(depth.sub(0.2).mul(1.1)).clamp(0, 1), depth.sub(0.88).mul(2).clamp(0, 0.25), 1));
  const world = varying(turning(flight, flight.at(clockNow).time)(facing));
  const own = varying(local.add(spin));
  // Darker while just thrown, because damp earth from below dries at its surface once it lies.
  const fresh = varying(smoothstep(0, 5, clockNow.sub(flight.start.w.add(flight.stillAt))).oneMinus());
  const rough = vec3(mx_noise_float(own.mul(3.1)), mx_noise_float(own.mul(3.1).add(7.7)), mx_noise_float(own.mul(3.1).add(19.3)));
  const fine = vec3(mx_noise_float(own.mul(8.3)), mx_noise_float(own.mul(8.3).add(3.9)), mx_noise_float(own.mul(8.3).add(11.7)));
  const crumbly = rough.add(fine.mul(0.6)).mul(grit).mul(broken.mul(-0.75).add(1));
  const normal = cameraViewMatrix.mul(vec4(normalize(world).add(earth.bump.mul(1.4)).add(crumbly), 0)).xyz;
  // Warmer than the soil's own, because a lump in the air or in shade is lit by the blue sky alone and reads as a grey stone.
  const color = earth.color.mul(vec3(1.2, 0.92, 0.63)).mul(tone.mul(0.4).add(0.66)).mul(mx_noise_float(own.mul(2.2).add(4.1)).mul(0.4).add(1)).mul(fine.x.mul(0.7).add(1).max(0.45)).mul(broken.mul(-0.3).add(1)).mul(fresh.mul(-0.3).add(1));
  const under = smoothstep(-0.35, 0.4, varying(local.y));
  const mesh = finish(geometry, { position: place(clockNow), before: place(clockBefore), normal, color, roughness: 0.96, casts: true, occlusion: mix(float(0.4), float(1), under) });
  mesh.material.envMapIntensity = 0.45;
  // The warm light the ground throws back, without which the side away from the sun is black, or blue from the sky.
  const away = smoothstep(-0.2, 0.55, normalize(world).dot(sunWorld)).oneMinus();
  mesh.material.emissiveNode = color.mul(vec3(1.2, 0.85, 0.55)).mul(away.mul(0.75));
  return mesh;
}

function tuftMaterial(geometry) {
  const flight = flightOf();
  const local = attribute('position', 'vec3');
  const facing = attribute('normal', 'vec3');
  const part = attribute('aPart', 'vec2');
  const spin = flight.look.z;
  const grass = step(0.5, fract(spin.mul(3.7)));
  const own = step(part.x.sub(grass).abs(), 0.5);
  const size = flight.look.x.div(0.03).clamp(0.7, 1.4).mul(own);
  const later = laterCraters(flight, flight.at(flight.start.w.add(flight.stillAt)).where);
  // Tipped over as far as onto its side, because a tuft that stands upright reads as a plant that grows there.
  const tip = fract(spin.mul(5.3)).sub(0.5).mul(3.4);
  const tipped = (vector) => turned(vector, vec4(sin(tip.mul(0.5)), 0, 0, cos(tip.mul(0.5))));
  const place = (clock) => {
    const now = flight.at(clock);
    const turn = turning(flight, now.time);
    const offset = turn(tipped(local.mul(size).add(vec3(0, flight.look.x.mul(mix(float(-0.45), float(0.55), grass)), 0)))).mul(step(flight.start.w, clock).mul(later.kept));
    return now.where.add(offset).add(later.lift);
  };
  const world = varying(turning(flight, flight.at(clockNow).time)(tipped(facing)));
  const hue = varying(fract(spin.mul(9.1).add(part.y.mul(3.3))));
  const kindOf = varying(grass);
  const green = mix(vec3(0.075, 0.1, 0.028), vec3(0.27, 0.2, 0.07), smoothstep(0.55, 0.85, hue));
  const root = mix(vec3(0.06, 0.04, 0.022), vec3(0.2, 0.145, 0.08), hue);
  const color = mix(root, green, kindOf).mul(mix(float(0.6), float(1.15), smoothstep(0, 0.03, varying(local.y.abs()))));
  const normal = cameraViewMatrix.mul(vec4(normalize(world), 0)).xyz;
  const mesh = finish(geometry, { position: place(clockNow), before: place(clockBefore), normal, color, roughness: 0.9, casts: true });
  mesh.material.side = 2;
  return mesh;
}

function steelMaterial(geometry) {
  const flight = flightOf();
  const local = attribute('position', 'vec3');
  const facing = attribute('normal', 'vec3');
  const spin = flight.look.z;
  const size = flight.look.x;
  const later = laterCraters(flight, flight.at(flight.start.w.add(flight.stillAt)).where);
  const place = (clock) => {
    const now = flight.at(clock);
    return now.where.add(turning(flight, now.time)(local.mul(size.mul(step(flight.start.w, clock).mul(later.kept))))).add(later.lift);
  };
  const world = varying(turning(flight, flight.at(clockNow).time)(facing));
  const patch = varying(local.x.mul(2.1).add(local.z.mul(3.7)).add(spin));
  const rust = smoothstep(0.2, 0.9, sin(patch.mul(3.1)).mul(sin(patch.mul(1.7).add(local.y))));
  const color = mix(vec3(0.016, 0.016, 0.015), vec3(0.045, 0.02, 0.008), varying(rust));
  const normal = cameraViewMatrix.mul(vec4(normalize(world), 0)).xyz;
  const mesh = finish(geometry, { position: place(clockNow), before: place(clockBefore), normal, color, roughness: 0.68, casts: true });
  // Low, because a smooth metal face turned to the sky flashes blue white and reads as glass.
  mesh.material.metalnessNode = float(0.3);
  return mesh;
}

export function createEarth(library, soil) {
  const shapes = { crumbs: crumbShape(), clods: clodShape(), tufts: tuftShape(), steel: steelShape() };
  const rooms = Object.fromEntries(Object.entries(shapes).map(([kind, base]) => [kind, room(kind, base)]));
  const meshes = {
    crumbs: material(rooms.crumbs.geometry, library, { grit: 0.3, blur: 0.65, stretch: 0.6 }),
    clods: material(rooms.clods.geometry, library, { grit: 0.95, blur: 0.4, stretch: 0.3 }),
    tufts: tuftMaterial(rooms.tufts.geometry),
    steel: steelMaterial(rooms.steel.geometry),
  };
  for (const mesh of Object.values(meshes)) mesh.visible = false;

  let seen = null;
  let jobs = [];
  let ground = null;
  const counts = { crumbs: 0, clods: 0, tufts: 0, steel: 0 };

  function show() {
    for (const [kind, mesh] of Object.entries(meshes)) {
      rooms[kind].geometry.instanceCount = counts[kind];
      mesh.visible = counts[kind] > 0;
    }
  }

  let eye = null;

  function begin(blasts, camera) {
    seen = blasts;
    eye = camera && { x: camera.x, y: camera.y, z: camera.z };
    jobs = [];
    ground = null;
    for (const kind of Object.keys(counts)) counts[kind] = 0;
  }

  function jobFor(i, blast, board, moves, jolts) {
    // Every crater that was there before a thing landed, whole, because the card adds only those dug after.
    const lift = (x, z, time) => craterAt(x, z, seen, time, whole);
    ground ??= groundFor({ closed: (square) => !board.isOpen(square) && !moves.has(square) && !jolts.has(square), slots: [...moves.values()].map((move) => move.slot), moved: [...jolts.values()], soil, lift });
    const into = Object.fromEntries(Object.entries(EACH).map(([kind, each]) => [kind, rooms[kind].buffer.array.subarray(i * each * STRIDE, (i + 1) * each * STRIDE)]));
    return createJob({ seed: board.seed, blast, index: i, ground, into, eye });
  }

  function work(i, most) {
    const job = jobs[i];
    const before = job.written();
    const taken = job.step(most);
    const after = job.written();
    for (const [kind, each] of Object.entries(EACH)) {
      const fresh = after[kind] - before[kind];
      if (!fresh) continue;
      rooms[kind].buffer.addUpdateRange((i * each + before[kind]) * STRIDE, fresh * STRIDE);
      rooms[kind].buffer.needsUpdate = true;
      counts[kind] = i * each + after[kind];
    }
    return taken;
  }

  function bigClods(i, most) {
    if (!jobs[i] || jobs[i].done < jobs[i].total) return [];
    const row = rooms.clods.buffer.array;
    return Array.from({ length: CLODS }, (_, k) => (i * CLODS + k) * STRIDE)
      .filter((at) => row[at + 16] > 0.025)
      .sort((a, b) => row[b + 16] - row[a + 16])
      .slice(0, most)
      .map((at) => ({ p: [row[at], row[at + 1], row[at + 2]], release: row[at + 3], v: [row[at + 4], row[at + 5], row[at + 6]], drag: row[at + 7] }));
  }

  return {
    bigClods,
    meshes: Object.values(meshes),
    drawn: () => Object.values(meshes).reduce((sum, mesh) => sum + (mesh.visible ? mesh.geometry.instanceCount : 0), 0),
    // Drawn for one picture at loading, so that nothing is compiled at the moment of a blast.
    warm() {
      for (const [kind, mesh] of Object.entries(meshes)) {
        rooms[kind].buffer.array[7] = 1;
        rooms[kind].geometry.instanceCount = 1;
        mesh.visible = true;
      }
    },
    update({ board, moves, blasts, jolts, now }, camera) {
      if (blasts !== seen) begin(blasts, camera);
      let left = PER_PICTURE;
      for (let i = 0; i < Math.min(blasts.length, MOST_BLASTS); i++) {
        const due = blasts[i].at <= now;
        if (!due && left <= 0) break;
        jobs[i] ??= jobFor(i, blasts[i], board, moves, jolts);
        if (jobs[i].done === jobs[i].total) continue;
        // A blast that is here is worked out whole before the picture, so that a moment taken again looks the same.
        left -= work(i, due ? Infinity : left);
      }
      show();
    },
  };
}
