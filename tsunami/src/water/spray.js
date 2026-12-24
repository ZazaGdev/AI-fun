import { InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, StorageBufferAttribute, Vector4 } from 'three/webgpu';
import {
  Discard, Fn, If, atomicAdd, atomicLoad, atomicStore, cameraPosition, cross, dot, exp, float, globalId, hash, instanceIndex, int, ivec2, length, max, mix, normalize, pmremTexture, screenUV, select, sin, smoothstep, sqrt, storage, texture, textureLoad, uint, uniform, uniformArray, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { STEP } from '../event/script.js';
import { GRID } from '../ground/height.js';
import { AMBIENT } from '../picture/sky.js';
import { brokenAt, gridUv } from './shape.js';

const COUNT = 100000;
const SOURCES = 8192;
const WIND = [2.6, 0, 0.7];
// Every fourth drop is a soft puff, because thrown water is seen as mist from further off and as drops from near.
const PUFF = 4;
const BLASTS = 8;
const BLAST_SECONDS = 1.3;

export function createSpray(renderer, { sim, sky, environment, picture }) {
  const { jump, fields, flow } = sim.dress;
  const { state } = sim.solver;
  const blasts = [0, 1].map(() => uniformArray(Array.from({ length: BLASTS }, () => new Vector4()), 'vec4'));
  const blowing = uniform(0, 'uint');
  let going = [];
  const values = (count) => new StorageBufferAttribute(new Float32Array(count * 4), 4);
  const [places, motions] = [values(COUNT), values(COUNT)];
  const place = storage(places, 'vec4', COUNT);
  const motion = storage(motions, 'vec4', COUNT);
  const source = storage(values(SOURCES * 2), 'vec4', SOURCES * 2);
  const found = storage(new StorageBufferAttribute(new Uint32Array(1), 1), 'uint', 1).toAtomic();
  const step = uniform(0, 'uint');
  const [nx, nz] = [GRID.nx / 2, GRID.nz / 2];

  const clear = Fn(() => { atomicStore(found.element(0), uint(0)); })().compute(1);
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
    If(amount.greaterThan(0.3).and(tall.greaterThan(0.45)).and(part.greaterThan(0.55)).and(part.lessThan(1.01)).and(fast).and(chance.lessThan(tall.mul(0.12).mul(brokenAt(vec2(x, z)).mul(0.8).add(0.2)))), () => {
      const k = atomicAdd(found.element(0), uint(1));
      If(k.lessThan(uint(SOURCES)), () => {
        source.element(k.mul(2)).assign(vec4(x, level, z, tall));
        source.element(k.mul(2).add(1)).assign(vec4(here.zw.div(amount), wild.y, amount));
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
      const strikes = wall.greaterThan(0.5).or(wall.greaterThan(0.1).and(moving.y.greaterThan(1.3)));
      // Only while the step stands out of the water, because the sea wall throws it up at the first blow and never again.
      const hits = ahead.w.sub(own).greaterThan(0.75).and(ahead.x.add(ahead.w).greaterThan(moving.x.sub(0.35))).and(ahead.x.lessThan(0.7));
      If(hits.or(strikes).and(chance.lessThan(pace.sub(3).mul(0.3))), () => {
        const k = atomicAdd(found.element(0), uint(1));
        If(k.lessThan(uint(SOURCES)), () => {
          source.element(k.mul(2)).assign(vec4(vec3(x, moving.x, z).add(vec3(heading.x, 0, heading.y).mul(0.7)), pace.negate()));
          source.element(k.mul(2).add(1)).assign(vec4(heading, wild.y, 1));
        });
      });
    });
  })().compute([Math.ceil(nx / 8), Math.ceil(nz / 8)], [8, 8]);

  const move = Fn(() => {
    const p = place.element(instanceIndex).toVar();
    const v = motion.element(instanceIndex).toVar();
    const soft = instanceIndex.mod(uint(PUFF)).equal(uint(0));
    const random = (k) => hash(instanceIndex.mul(uint(13)).add(uint(k)).add(step.mul(uint(104729))));
    If(p.w.greaterThan(0), () => {
      const drag = select(soft, float(1.4), 0.22);
      const fall = select(soft, float(-1.1), -9.81);
      const wind = vec3(...WIND);
      v.xyz.assign(v.xyz.add(wind.sub(v.xyz).mul(drag).add(vec3(0, fall, 0)).mul(STEP)));
      p.xyz.addAssign(v.xyz.mul(STEP));
      p.w.subAssign(float(STEP).div(v.w));
      const level = texture(flow, gridUv(p.xz), 0).x;
      If(p.y.lessThan(level.sub(0.1)).or(p.y.lessThan(-9)), () => { p.w.assign(0); });
      place.element(instanceIndex).assign(p);
      motion.element(instanceIndex).assign(v);
    }).Else(() => {
      const pick = uint(random(1).mul(SOURCES));
      const mine = uint(random(11).mul(BLASTS));
      If(mine.lessThan(blowing).and(random(12).lessThan(0.05)), () => {
        const a = blasts[0].element(mine).toVar();
        const b = blasts[1].element(mine).toVar();
        const r = (k) => random(k).sub(0.5);
        place.element(instanceIndex).assign(vec4(a.x.add(r(13).mul(a.w)), a.y.add(r(14).mul(b.w)), a.z.add(r(15).mul(b.z)), 1));
        motion.element(instanceIndex).assign(vec4(b.x.add(r(16).mul(5)), random(17).pow(2).mul(select(soft, float(4), 9)).add(0.5), b.y.add(r(18).mul(5)), select(soft, random(19).mul(3).add(2.2), random(19).mul(1.2).add(0.6))));
      }).ElseIf(pick.lessThan(atomicLoad(found.element(0))).and(random(2).lessThan(0.5)), () => {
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
        const at = a.xz.add(b.xy.mul(ahead)).add(side.mul(random(4).sub(0.5).mul(2.4)));
        const throwUp = random(6).pow(2.5).mul(sqrt(tall)).mul(mix(2.6, 3.4, torn)).add(mix(0.4, 1.5, torn));
        const burst = random(7).mul(0.65).add(0.7);
        const wild = random(8).sub(0.5).mul(3.2);
        place.element(instanceIndex).assign(vec4(at.x, a.y.add(random(5).sub(0.45).mul(tall).mul(0.35).mul(float(1).sub(torn.mul(0.7)))), at.y, 1));
        motion.element(instanceIndex).assign(vec4(b.x.mul(run).mul(burst).add(side.x.mul(wild)), throwUp, b.y.mul(run).mul(burst).add(side.y.mul(wild)), select(soft, random(9).mul(1.8).add(1), random(9).mul(0.9).add(0.45))));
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
  const flying = v.xyz.sub(eye.mul(dot(v.xyz, eye)));
  const pace = length(flying);
  const up = normalize(mix(flying.div(max(pace, 0.01)), vec3(0, 1, 0), soft).add(vec3(0, 0.001, 0)));
  const right = normalize(cross(up, eye));
  const drop = seed.pow(4).mul(0.05).add(0.01).mul(away.mul(0.02).add(1));
  const wide = mix(drop, seed.mul(0.7).add(0.7).mul(age.mul(2.2).add(1)), soft);
  const long = mix(drop.add(pace.mul(0.016)), wide, soft);
  const corner = uv().sub(0.5);
  const at = p.xyz.add(right.mul(corner.x.mul(wide))).add(up.mul(corner.y.mul(long)));
  material.positionNode = select(p.w.greaterThan(0), at, vec3(0, -900, 0));

  const shared = varying(vec4(soft, p.w, seed, texture(fields, gridUv(p.xz), 0).y));
  const world = varying(at);
  const seen = varying(away);
  material.colorNode = Fn(() => {
    const c = uv().sub(0.5).mul(2);
    const r = length(c);
    const gap = picture.distance(screenUV).sub(picture.ahead(world)).toVar();
    If(gap.lessThan(0.02), () => { Discard(); });
    const ragged = sin(c.x.mul(9).add(shared.z.mul(50))).mul(sin(c.y.mul(7).add(shared.z.mul(91)))).mul(0.5).add(0.5);
    const puff = exp(r.mul(r).mul(-3.2)).sub(0.04).max(0).mul(mix(0.55, 1, ragged)).mul(smoothstep(0, 0.12, float(1).sub(shared.y))).mul(shared.y).mul(0.24);
    const bead = smoothstep(1, 0.2, r).mul(0.75);
    const alpha = mix(bead, puff, shared.x).mul(gap.div(mix(0.15, 1.1, shared.x)).saturate()).mul(smoothstep(0.3, 1.3, seen));
    const mud = smoothstep(0.05, 0.8, shared.w).mul(smoothstep(0.45, 0.95, shared.y).mul(0.45).add(0.55));
    const tint = mix(vec3(0.92, 0.95, 0.96), vec3(0.66, 0.57, 0.45), mud);
    const view = normalize(world.sub(cameraPosition));
    const forward = max(0, dot(view, sky.sunNode)).pow(4).mul(0.55);
    const lit = pmremTexture(environment, vec3(0, 1, 0), float(1)).mul(0.8 * AMBIENT).add(vec3(1, 0.94, 0.85).mul(sky.sunLight / Math.PI * 0.6).mul(forward.add(0.62)));
    return vec4(mix(lit.mul(tint), sky.haze, sky.hazeAmount), alpha);
  })();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  picture.addSpray(mesh);

  return {
    attributes: { places, motions },
    blast(at, spread, [u, w]) {
      going.push({ left: BLAST_SECONDS, values: [[...at, spread[0]], [u, w, spread[2], spread[1]]] });
      if (going.length > BLASTS) going.shift();
    },
    step(_, steps) {
      step.value = steps % 100000;
      going.forEach(({ values: both }, i) => both.forEach((v, k) => blasts[k].array[i].set(...v)));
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
