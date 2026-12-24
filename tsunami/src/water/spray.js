import { InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, StorageBufferAttribute } from 'three/webgpu';
import {
  Discard, Fn, If, atomicAdd, atomicLoad, atomicStore, cameraPosition, cross, dot, exp, float, globalId, hash, instanceIndex, int, length, max, mix, normalize, pmremTexture, screenUV, select, sin, smoothstep, sqrt, storage, texture, textureLoad, uint, uniform, uv, varying, vec2, vec3, vec4,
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

export function createSpray(renderer, { sim, sky, environment, picture }) {
  const { jump, fields, flow } = sim.dress;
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
    const fast = length(moving.zw).greaterThan(2.5).and(moving.y.greaterThan(0.2)).and(wild.z.greaterThan(0.2));
    const part = level.sub(here.x).div(max(tall, 0.2));
    const chance = hash(uint(j.mul(nx).add(i)).add(step.mul(7919)));
    If(amount.greaterThan(0.3).and(tall.greaterThan(0.45)).and(part.greaterThan(0.55)).and(part.lessThan(1.01)).and(fast).and(chance.lessThan(tall.mul(0.12).mul(brokenAt(vec2(x, z)).mul(0.8).add(0.2)))), () => {
      const k = atomicAdd(found.element(0), uint(1));
      If(k.lessThan(uint(SOURCES)), () => {
        source.element(k.mul(2)).assign(vec4(x, level, z, tall));
        source.element(k.mul(2).add(1)).assign(vec4(here.zw.div(amount), wild.y, amount));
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
      If(pick.lessThan(atomicLoad(found.element(0))).and(random(2).lessThan(0.5)), () => {
        const a = source.element(pick.mul(2)).toVar();
        const b = source.element(pick.mul(2).add(1)).toVar();
        const tall = a.w;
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
  const drop = seed.pow(3).mul(0.085).add(0.014).mul(away.mul(0.035).add(1));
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
    const mud = smoothstep(0.05, 0.8, shared.w).mul(0.75);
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
    step(_, steps) {
      step.value = steps % 100000;
      renderer.compute([clear, gather, move]);
    },
    restart: () => renderer.compute(wipe),
  };
}
