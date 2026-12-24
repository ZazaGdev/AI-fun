import { InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, StorageBufferAttribute, Vector4 } from 'three/webgpu';
import {
  Discard, Fn, If, atomicAdd, atomicLoad, atomicStore, cameraPosition, cos, cross, dot, exp, float, globalId, hash, instanceIndex, int, ivec2, length, max, mix, normalize, pmremTexture, screenUV, select, sin, smoothstep, sqrt, storage, texture, textureLoad, uint, uniform, uniformArray, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { STEP } from '../event/script.js';
import { GRID } from '../ground/height.js';
import { AMBIENT } from '../picture/sky.js';
import { brokenAt, gridUv, landAt } from './shape.js';

const FREE = 100000;
// Kept apart for the walls, because the crests in the bay use up all others just before the front reaches the houses.
const HELD = 50000;
const COUNT = FREE + HELD;
const SOURCES = 8192;
const WALLS = 2048;
const WIND = [2.6, 0, 0.7];
// Every fourth drop is a soft puff, because thrown water is seen as mist from further off and as drops from near.
const PUFF = 4;
// Added to the life of a drop to mark a torn sheet of water, because every storage buffer this pass may bind is in use.
const SHEET = 10;
const BLASTS = 8;
const BLAST_SECONDS = 1.1;

export function createSpray(renderer, { sim, sky, environment, picture, chop }) {
  const { jump, fields, flow, tumbling } = sim.dress;
  const { state } = sim.solver;
  const blasts = [0, 1, 2].map(() => uniformArray(Array.from({ length: BLASTS }, () => new Vector4()), 'vec4'));
  const blowing = uniform(0, 'uint');
  let going = [];
  const values = (count) => new StorageBufferAttribute(new Float32Array(count * 4), 4);
  const [places, motions] = [values(COUNT), values(COUNT)];
  const place = storage(places, 'vec4', COUNT);
  const motion = storage(motions, 'vec4', COUNT);
  const source = storage(values((SOURCES + WALLS) * 2), 'vec4', (SOURCES + WALLS) * 2);
  const found = storage(new StorageBufferAttribute(new Uint32Array(2), 1), 'uint', 2).toAtomic();
  const step = uniform(0, 'uint');
  const [nx, nz] = [GRID.nx / 2, GRID.nz / 2];

  const clear = Fn(() => { for (const k of [0, 1]) atomicStore(found.element(k), uint(0)); })().compute(1);
  const gather = Fn(() => {
    const i = int(globalId.x);
    const j = int(globalId.y);
    const here = textureLoad(jump, vec2(i, j).toIVec2()).toVar();
    const amount = length(here.zw).toVar();
    const tall = here.y.sub(here.x).toVar();
    const moving = textureLoad(flow, vec2(i.mul(2), j.mul(2)).toIVec2()).toVar();
    const level = moving.x;
    const wild = textureLoad(fields, vec2(i.mul(2), j.mul(2)).toIVec2()).toVar();
    const x = float(i).add(0.5).div(nx).mul(GRID.nx * GRID.dx).add(GRID.x0);
    const z = float(j).add(0.5).div(nz).mul(GRID.nz * GRID.dx).add(GRID.z0);
    const fast = length(moving.zw).greaterThan(3.5).and(moving.y.greaterThan(0.25)).and(wild.z.greaterThan(0.4));
    const part = level.sub(here.x).div(max(tall, 0.2));
    const chance = hash(uint(j.mul(nx).add(i)).add(step.mul(7919)));
    // Off brown water in the bay only where it foams, because the wave thrown back ends smooth there and mist hung over it as a white ball.
    const foams = mix(1, smoothstep(0.25, 0.5, wild.x), smoothstep(0.5, 0.9, wild.y));
    const often = mix(foams.mul(0.12), 0.4, landAt(x));
    If(amount.greaterThan(0.3).and(tall.greaterThan(0.45)).and(part.greaterThan(0.55)).and(part.lessThan(1.01)).and(fast).and(chance.lessThan(tall.mul(often).mul(brokenAt(vec2(x, z)).mul(0.8).add(0.2)))), () => {
      const k = atomicAdd(found.element(0), uint(1));
      If(k.lessThan(uint(SOURCES)), () => {
        source.element(k.mul(2)).assign(vec4(x, level, z, tall));
        source.element(k.mul(2).add(1)).assign(vec4(here.zw.div(amount), wild.y, amount));
      });
    });
    const tumbles = textureLoad(tumbling, ivec2(i, j)).toVar();
    If(tumbles.x.greaterThan(0.3).and(moving.y.greaterThan(0.8)).and(chance.lessThan(tumbles.x.mul(tumbles.w).mul(0.12))), () => {
      const k = atomicAdd(found.element(0), uint(1));
      If(k.lessThan(uint(SOURCES)), () => {
        source.element(k.mul(2)).assign(vec4(x, level, z, tumbles.w.mul(5).clamp(0.6, 2.4)));
        source.element(k.mul(2).add(1)).assign(vec4(tumbles.yz, wild.y, -1));
      });
    });
    const heading = moving.zw.div(max(length(moving.zw), 0.01)).toVar();
    const pace = length(moving.zw).toVar();
    If(pace.greaterThan(2.6).and(moving.y.greaterThan(0.35)), () => {
      const cellAt = (metres) => {
        const [a, b] = [0, 1].map((k) => [i, j][k].mul(2).add([heading.x, heading.y][k].mul(metres / GRID.dx).round().toInt()));
        return state.element(b.clamp(0, GRID.nz - 1).mul(GRID.nx).add(a.clamp(0, GRID.nx - 1)));
      };
      const ahead = cellAt(1.5).toVar();
      const own = moving.x.sub(moving.y);
      const wall = textureLoad(sim.solidAt, ivec2(i.mul(2).add(heading.x.mul(3).round().toInt()), j.mul(2).add(heading.y.mul(3).round().toInt()))).x.toVar();
      // Walls above a torn-out ground floor count too, because the solver knows nothing of them and water still hits them.
      const strikes = wall.greaterThan(0.5).and(ahead.w.greaterThan(moving.x)).or(wall.greaterThan(0.1).and(moving.y.greaterThan(1.3)));
      // Only while the step stands out of the water, because the sea wall throws it up at the first blow and never again.
      const hits = ahead.w.sub(own).greaterThan(0.75).and(ahead.x.add(ahead.w).greaterThan(moving.x.sub(0.35))).and(ahead.x.lessThan(0.7));
      // By depth times speed squared, because the thin sheet that drains off in the end is fast too but has no weight to throw.
      const weight = smoothstep(8, 18, moving.y.mul(pace).mul(pace));
      If(hits.or(strikes).and(chance.lessThan(pace.sub(3).mul(0.3).mul(weight))), () => {
        const k = atomicAdd(found.element(0), uint(1));
        If(k.lessThan(uint(SOURCES)), () => {
          source.element(k.mul(2)).assign(vec4(vec3(x, moving.x, z).add(vec3(heading.x, 0, heading.y).mul(0.7)), pace.negate()));
          source.element(k.mul(2).add(1)).assign(vec4(heading, wild.y, 1));
        });
      });
    });
    const heightAt = (a, b) => state.element(b.clamp(0, GRID.nz - 1).mul(GRID.nx).add(a.clamp(0, GRID.nx - 1))).w;
    // At the wall itself the solver has the water stand still, so the blow is read from what still runs at it some metres out.
    const place2 = ivec2(i.mul(2), j.mul(2));
    If(moving.y.greaterThan(0.12).and(textureLoad(sim.solidAt, place2).x.lessThan(0.1)).and(x.lessThan(190)).and(z.abs().lessThan(150)), () => {
      for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const wall = textureLoad(sim.solidAt, place2.add(ivec2(ax * 2, az * 2))).x.toVar();
        // A wall throws water up at the first blow and as long as it stands out of it. Without this a hut that the flood ran over,
        // and one that was falling, went on throwing water from the place of its wall: a box of spray for two seconds.
        const over = heightAt(place2.x.add(ax * 2), place2.y.add(az * 2)).sub(moving.x).toVar();
        const throws = max(smoothstep(0.1, 1, over), smoothstep(0.02, 0.25, wild.w).mul(smoothstep(-5, -2.5, over))).toVar();
        If(wall.greaterThan(0.5).and(throws.greaterThan(0)), () => {
          const runs = [1.5, 3, 5].map((metres) => {
            const cell = state.element(place2.y.sub(Math.round(az * metres / GRID.dx)).clamp(0, GRID.nz - 1).mul(GRID.nx).add(place2.x.sub(Math.round(ax * metres / GRID.dx)).clamp(0, GRID.nx - 1))).toVar();
            return select(cell.x.greaterThan(0.25), cell.y.mul(ax).add(cell.z.mul(az)).div(max(cell.x, 0.25)), 0);
          });
          const blow = max(runs[0], max(runs[1], runs[2])).toVar();
          If(chance.lessThan(blow.sub(3).mul(0.35).mul(throws)), () => {
            // Noted several times where it is low, because all of the burst has to leave in the tenth of a second before the water is over it.
            const low = smoothstep(5, 2.5, over).toVar();
            for (let again = 0; again < 5; again++) If(low.greaterThan(again / 5 - 0.1), () => {
              const k = atomicAdd(found.element(1), uint(1)).toVar();
              If(k.lessThan(uint(WALLS)), () => {
                source.element(k.add(uint(SOURCES)).mul(2)).assign(vec4(x.add(ax * 0.8), moving.x, z.add(az * 0.8), blow.min(mix(9, 11, low))));
                source.element(k.add(uint(SOURCES)).mul(2).add(1)).assign(vec4(ax, az, wild.y, low));
              });
            });
          });
        });
      }
    });
  })().compute([Math.ceil(nx / 8), Math.ceil(nz / 8)], [8, 8]);

  const move = Fn(() => {
    const p = place.element(instanceIndex).toVar();
    const v = motion.element(instanceIndex).toVar();
    const soft = instanceIndex.mod(uint(PUFF)).equal(uint(0));
    const random = (k) => hash(instanceIndex.mul(uint(13)).add(uint(k)).add(step.mul(uint(104729))));
    const mine = uint(random(11).mul(BLASTS));
    const [a0, b0, c0] = blasts.map((one) => one.element(mine).toVar());
    If(p.w.greaterThan(0), () => {
      // Mist of a front in the streets keeps up with it, because left behind at once it is never seen before the wall.
      const drag = select(soft, mix(float(1.4), 0.7, landAt(p.x)), select(v.w.greaterThan(SHEET), float(0.55), 0.22));
      const fall = select(soft, float(-1.1), -9.81);
      const wind = vec3(...WIND);
      v.xyz.assign(v.xyz.add(wind.sub(v.xyz).mul(drag).add(vec3(0, fall, 0)).mul(STEP)));
      p.xyz.addAssign(v.xyz.mul(STEP));
      p.w.subAssign(float(STEP).div(v.w.mod(SHEET)));
      const level = texture(flow, gridUv(p.xz), 0).x;
      If(p.y.lessThan(level.sub(0.1)).or(p.y.lessThan(-9)), () => { p.w.assign(0); });
      place.element(instanceIndex).assign(p);
      motion.element(instanceIndex).assign(v);
    }).ElseIf(mine.lessThan(blowing).and(random(12).lessThan(c0.x.mul(0.05))), () => {
      // Out of a round place and outwards, because drops that start all over the box of a house hang there as that box.
      const round = random(13).mul(6.2832).toVar();
      const out = sqrt(random(15)).toVar();
      const way = vec2(cos(round), sin(round)).toVar();
      const tongue = hash(uint(round.mul(1.6)).add(mine.mul(uint(31))).add(uint(c0.z))).toVar();
      const isTorn = soft.not().and(random(21).lessThan(0.3));
      const up = random(17).pow(1.4).mul(tongue.mul(0.9).add(0.35)).mul(out.mul(-0.55).add(1)).mul(c0.y).mul(select(soft, 0.6, 1)).add(0.8);
      const outwards = way.mul(out).mul(tongue.mul(3.5).add(2)).add(b0.xy.mul(random(16).mul(1.1).add(0.35)));
      const at = a0.xz.add(way.mul(out).mul(vec2(a0.w, b0.z)).mul(0.42)).toVar();
      const y = a0.y.add(random(14).sub(0.8).mul(b0.w).mul(0.45)).toVar();
      const over = texture(flow, gridUv(at), 0).x.add(0.1).toVar();
      // What breaks deep under water throws little up, or the sea wall leaves a grey belt of mist along the whole front.
      const starts = random(20).lessThan(exp(max(0, over.sub(y)).mul(-0.6)).mul(b0.w.div(2.5).min(1)));
      place.element(instanceIndex).assign(vec4(at.x, max(y, over), at.y, select(starts, 1, 0)));
      motion.element(instanceIndex).assign(vec4(outwards.x, up, outwards.y, select(soft, random(19).mul(2.6).add(1.6), random(19).mul(1).add(0.7).add(select(isTorn, SHEET, 0)))));
    }).ElseIf(instanceIndex.greaterThanEqual(uint(FREE)), () => {
      const walls = atomicLoad(found.element(1)).min(uint(WALLS)).toVar();
      If(random(2).lessThan(float(walls).mul(20 / HELD)), () => {
        const pick = uint(random(1).mul(float(walls))).min(uint(WALLS - 1)).add(uint(SOURCES));
        const a = source.element(pick.mul(2)).toVar();
        const b = source.element(pick.mul(2).add(1)).toVar();
        const side = vec2(b.y.negate(), b.x);
        // The same for a stretch of wall and a third of a second, because thrown water rises in tongues and not as a haze.
        const tongue = hash(uint(a.x.add(a.z).mul(0.6).add(900).floor()).add(step.div(uint(20)).mul(uint(197))));
        const tall = random(6).pow(1.5).mul(tongue.mul(1.15).add(0.3)).toVar();
        const at = a.xz.add(side.mul(random(4).sub(0.5).mul(1.5))).sub(b.xy.mul(random(5).mul(0.35).add(0.1)));
        // A fan only over something low, because at the front of a house water has no way inland and can only go up and back.
        const low = b.w;
        const isTorn = soft.not().and(random(21).lessThan(mix(0.6, 0.4, low)));
        const aside = random(8).sub(0.5).mul(2).toVar();
        const wild = aside.mul(a.w).mul(mix(0.18, 0.62, low));
        const back = mix(random(7).mul(tall.oneMinus().max(0).mul(1.6).add(0.5)).add(0.1).negate(), a.w.mul(random(7).mul(0.7).add(0.15)), low);
        tall.mulAssign(aside.mul(aside).mul(low).mul(-0.6).add(1));
        place.element(instanceIndex).assign(vec4(at.x, a.y.add(random(3).mul(0.6).sub(0.25)), at.y, 1));
        motion.element(instanceIndex).assign(vec4(b.x.mul(back).add(side.x.mul(wild)), a.w.mul(tall).mul(1.45).add(1), b.y.mul(back).add(side.y.mul(wild)), select(soft, random(9).mul(1.2).add(1.1), random(9).mul(0.7).add(tall).add(0.5).min(2.2).add(select(isTorn, SHEET, 0)))));
      });
    }).Else(() => {
      const pick = uint(random(1).mul(SOURCES));
      If(pick.lessThan(atomicLoad(found.element(0))).and(random(2).lessThan(0.5)), () => {
        const a = source.element(pick.mul(2)).toVar();
        const b = source.element(pick.mul(2).add(1)).toVar();
        const tall = a.w.abs();
        If(a.w.lessThan(0), () => {
          const side = vec2(b.y.negate(), b.x);
          const at = a.xz.add(side.mul(random(4).sub(0.5).mul(1.3)));
          // One height for every metre of wall and tenth of a second, because thrown water rises in ragged tongues and not as a haze.
          const tongue = hash(uint(a.x.add(a.z).add(900).floor()).add(step.div(uint(6)).mul(uint(131))));
          const up = tall.mul(random(6).pow(1.6).mul(1.5).add(0.55)).mul(tongue.mul(1.1).add(0.55)).min(15);
          const back = random(7).mul(1.9).add(0.3).negate();
          const wild = random(8).sub(0.5).mul(tall.mul(0.4));
          place.element(instanceIndex).assign(vec4(at.x, a.y.add(random(5).sub(0.3).mul(0.7)), at.y, 1));
          motion.element(instanceIndex).assign(vec4(b.x.mul(back).add(side.x.mul(wild)), up, b.y.mul(back).add(side.y.mul(wild)), select(soft, random(9).mul(1.2).add(1.1), random(9).mul(0.9).add(1.1))));
        }).Else(() => {
        // In the bay the wave outruns the spray torn from its crest, so the spray trails behind it as a curtain.
        const torn = smoothstep(25, -15, a.x).mul(random(10).lessThan(0.7).select(1, 0)).toVar();
        const run = sqrt(tall.mul(9.81)).mul(mix(1.15, 0.5, torn)).add(1);
        const side = vec2(b.y.negate(), b.x);
        const ahead = random(3).mul(0.7).add(0.1).mul(tall.min(4)).mul(0.75);
        const at = a.xz.add(b.xy.mul(ahead)).add(side.mul(random(4).sub(0.5).mul(2.4))).toVar();
        const throwUp = random(6).pow(2.5).mul(sqrt(tall)).mul(mix(2.6, 3.4, torn)).add(mix(0.4, 1.5, torn));
        const burst = random(7).mul(0.65).add(0.7);
        // In the streets the front runs faster than drops fly off a wave of its height, and would swallow them as they leave it.
        const carried = length(texture(flow, gridUv(a.xz), 0).zw).mul(random(7).mul(0.3).add(1)).add(0.5);
        // Where water tumbles against the current, drops go up and fall back, and nothing carries them down the step.
        const pace = select(b.w.lessThan(0), burst, mix(run.mul(burst), carried, landAt(a.x))).toVar();
        const wild = random(8).sub(0.5).mul(3.2);
        const inTown = random(12).lessThan(landAt(a.x)).toVar();
        const atFoot = inTown.and(random(22).lessThan(0.4)).toVar();
        const isTorn = inTown.and(soft.not()).and(random(21).lessThan(0.14));
        const y = select(atFoot, a.y.sub(tall.mul(random(5).mul(0.35).add(0.6))), a.y.add(random(5).sub(0.45).mul(tall).mul(0.35).mul(float(1).sub(torn.mul(0.7)))));
        at.addAssign(b.xy.mul(select(atFoot, random(23).add(1.4), select(inTown, 0.9, 0))));
        place.element(instanceIndex).assign(vec4(at.x, y, at.y, 1));
        motion.element(instanceIndex).assign(vec4(b.x.mul(pace).add(side.x.mul(wild)), throwUp.add(select(isTorn, random(24).mul(1.6).add(0.8), 0)), b.y.mul(pace).add(side.y.mul(wild)), select(soft, random(9).mul(1.8).add(1), random(9).mul(0.9).add(0.45)).add(select(isTorn, SHEET, 0))));
        });
      });
    });
  })().compute(COUNT);

  const wipe = Fn(() => {
    place.element(instanceIndex).assign(vec4(0));
    motion.element(instanceIndex).assign(vec4(0, 0, 0, 1));
  })().compute(COUNT);

  const geometry = new InstancedBufferGeometry();
  const plane = new PlaneGeometry(1, 1);
  geometry.setIndex(plane.index);
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('uv', plane.attributes.uv);
  geometry.instanceCount = COUNT;

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  const p = storage(places, 'vec4', COUNT).toReadOnly().element(instanceIndex);
  const v = storage(motions, 'vec4', COUNT).toReadOnly().element(instanceIndex);
  const soft = instanceIndex.mod(uint(PUFF)).equal(uint(0)).select(1, 0);
  const seed = hash(instanceIndex);
  const age = float(1).sub(p.w);
  const toEye = cameraPosition.sub(p.xyz);
  const away = length(toEye);
  const eye = toEye.div(away);
  const sheet = v.w.greaterThan(SHEET).select(1, 0);
  const flying = v.xyz.sub(eye.mul(dot(v.xyz, eye)));
  const pace = length(flying);
  const up = normalize(mix(flying.div(max(pace, 0.01)), vec3(0, 1, 0), soft).add(vec3(0, 0.001, 0)));
  const right = normalize(cross(up, eye));
  const drop = seed.pow(4).mul(0.05).add(0.01).mul(away.mul(0.02).add(1));
  // Smaller where a front tears itself, because the large ones of a blow on a house front hide the whole wall there.
  const small = landAt(p.x).mul(smoothstep(4, 9, length(v.xz))).toVar();
  const torn = seed.mul(0.7).add(0.35).mul(age.mul(1.5).add(0.8)).mul(small.mul(-0.68).add(1));
  const wide = mix(mix(drop, torn, sheet), seed.mul(0.7).add(0.7).mul(age.mul(2.2).add(1)), soft);
  const long = mix(mix(drop.add(pace.mul(mix(0.016, 0.007, landAt(p.x)))), torn.mul(1.25).add(pace.mul(small.mul(-0.056).add(0.07))), sheet), wide, soft);
  const corner = uv().sub(0.5);
  const at = p.xyz.add(right.mul(corner.x.mul(wide))).add(up.mul(corner.y.mul(long)));
  material.positionNode = select(p.w.greaterThan(0), at, vec3(0, -900, 0));

  const shared = varying(vec4(soft.add(sheet.mul(2)), p.w, seed, texture(fields, gridUv(p.xz), 0).y));
  const world = varying(at);
  const seen = varying(away);
  material.colorNode = Fn(() => {
    const c = uv().sub(0.5).mul(2);
    const r = length(c);
    const gap = picture.distance(screenUV).sub(picture.ahead(world)).toVar();
    If(gap.lessThan(0.02), () => { Discard(); });
    const ragged = sin(c.x.mul(9).add(shared.z.mul(50))).mul(sin(c.y.mul(7).add(shared.z.mul(91)))).mul(0.5).add(0.5);
    const puff = exp(r.mul(r).mul(-3.2)).sub(0.04).max(0).mul(mix(0.55, 1, ragged)).mul(smoothstep(0, 0.12, float(1).sub(shared.y))).mul(shared.y).mul(mix(0.24, 0.13, landAt(world.x)));
    const bead = smoothstep(1, 0.2, r).mul(0.75);
    // Eaten away from the thin places on, so that a sheet of water tears into threads and drops as it rises.
    const lace = texture(chop, uv().mul(vec2(0.3, 0.1)).add(vec2(shared.z.mul(17), shared.z.mul(31)))).r.mul(0.5).add(0.5);
    const fine = texture(chop, uv().mul(vec2(1.05, 0.3)).add(vec2(shared.z.mul(43), shared.z.mul(11)))).r.mul(0.5).add(0.5);
    const worn = float(1).sub(shared.y).mul(0.42).add(0.27).add(r.mul(r).mul(0.32));
    // The edge is torn as well, because a sheet with the outline of an oval flies past like a leaf.
    const outline = smoothstep(1, 0.45, r.add(fine.sub(0.5).mul(0.9)).add(lace.sub(0.5).mul(0.7))).mul(smoothstep(1, 0.8, r));
    const veil = smoothstep(worn, worn.add(0.2), lace.mul(0.62).add(fine.mul(0.42))).mul(outline).mul(smoothstep(0, 0.35, shared.y)).mul(0.8);
    const isSheet = shared.x.greaterThan(1.5);
    const isPuff = select(isSheet, 0, shared.x);
    const alpha = select(isSheet, veil, mix(bead, puff, isPuff)).mul(gap.div(select(isSheet, 0.55, mix(0.15, 1.1, isPuff))).saturate()).mul(smoothstep(0.3, 1.3, seen));
    // On land by its place, because a drop that flies ahead of the front is over ground where no mud has been yet.
    const mud = smoothstep(0.05, 0.8, max(shared.w, landAt(world.x))).mul(max(smoothstep(0.45, 0.95, shared.y).mul(0.45).add(0.55), landAt(world.x).mul(isPuff.oneMinus())));
    const dirt = mix(mix(vec3(0.66, 0.57, 0.45), vec3(0.74, 0.7, 0.63), landAt(world.x)), vec3(0.42, 0.35, 0.27), landAt(world.x).mul(isPuff.oneMinus()));
    const tint = mix(vec3(0.92, 0.95, 0.96), select(isSheet, vec3(0.7, 0.63, 0.53), dirt), select(isSheet, shared.z.mul(0.35).add(0.72), mud));
    const view = normalize(world.sub(cameraPosition));
    const forward = max(0, dot(view, sky.sunNode)).pow(4).mul(0.55);
    const lit = pmremTexture(environment, vec3(0, 1, 0), float(1)).mul(0.8 * AMBIENT).add(vec3(1, 0.94, 0.85).mul(sky.sunLight / Math.PI * 0.6).mul(forward.add(0.62)));
    return vec4(mix(lit.mul(tint).mul(select(isSheet, fine.mul(0.75).add(0.36), 1)), sky.haze, sky.hazeAmount), alpha);
  })();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  picture.addSpray(mesh);

  return {
    mesh, attributes: { places, motions }, heldFrom: FREE,
    /** A burst that opens like a fan: `spread` is the size of what breaks, `[u, w]` the speed at which the current takes the drops along. */
    blast(at, spread, [u, w]) {
      going.push({ left: BLAST_SECONDS, seed: Math.round(at[0] * 7 + at[2] * 13) + 9000, up: Math.min(12, 5.5 + spread[1] * 1.3), values: [[...at, spread[0]], [u, w, spread[2], spread[1]]] });
      if (going.length > BLASTS) going.shift();
    },
    step(_, steps) {
      step.value = steps % 100000;
      going.forEach(({ values: both, left, seed, up }, i) => {
        both.forEach((v, k) => blasts[k].array[i].set(...v));
        const share = left / BLAST_SECONDS;
        blasts[2].array[i].set(share ** 2.5, up * (0.5 + 0.5 * share), seed + Math.floor(left * 7) * 57, 0);
      });
      blowing.value = going.length;
      for (const one of going) one.left -= STEP;
      going = going.filter((one) => one.left > 0);
      renderer.compute([clear, gather, move]);
    },
    restart() {
      going = [];
      renderer.compute(wipe);
    },
  };
}
