import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, Vector4 } from 'three/webgpu';
import {
  attribute, cameraPosition, cross, dot, float, floor, fract, instanceIndex, int, max, mix, normalize, positionGeometry, positionView, pow,
  saturate, screenUV, sin, cos, smoothstep, uniform, uniformArray, varying, vec2, vec3,
} from 'three/tsl';
import { ownSpeed, pixelAtOne, sunWorld } from '../picture/frame.js';
import { randomFrom } from '../place/noise.js';
import { GRAVITY, POOL } from '../place/river-shape.js';
import { viewZAt, waterTime } from '../place/water-kit.js';

export const SPLASH = { leave: 0, land: 1, slap: 2, burst: 3 };
export const SLOTS = 18;
export const EACH = 1100;
const LASTS = { 0: 3.8, 1: 1.9, 2: 1.2, 3: 1.1 };

export function dropData(seed = 97) {
  const random = randomFrom(seed);
  const data = new Float32Array(EACH * 4);
  for (let i = 0; i < data.length; i++) data[i] = random();
  return data;
}

export function createSplashes(noise, sunColor) {
  const vectors = () => uniformArray(Array.from({ length: SLOTS }, () => new Vector4()), 'vec4');
  const from = vectors();
  const speed = vectors();
  const more = vectors();
  const axes = vectors();

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  const drops = dropData();
  const all = new Float32Array(EACH * SLOTS * 4);
  for (let s = 0; s < SLOTS; s++) all.set(drops, s * EACH * 4);
  geometry.setAttribute('drop', new InstancedBufferAttribute(all, 4));
  geometry.instanceCount = 0;

  const index = int(instanceIndex);
  const slot = index.div(EACH);
  const n = float(index.mod(EACH));
  const R = attribute('drop', 'vec4');
  const A = from.element(slot);
  const B = speed.element(slot);
  const C = more.element(slot);
  const [type, end, length, seed] = [C.x, C.y, C.z, C.w];
  const [r1, r2, r3] = [fract(R.x.add(seed)), fract(R.y.add(seed.mul(3.1))), fract(R.z.add(seed.mul(7.7)))];
  const r4 = R.w;
  const flight = type.lessThan(0.5);
  const slap = type.greaterThan(1.5).and(type.lessThan(2.5));
  const burst = type.greaterThan(2.5);

  const gout = n.lessThan(46);
  const crown = n.lessThan(400).and(gout.not());
  const rope = n.lessThan(640).and(n.greaterThanEqual(400));
  const last = n.greaterThanEqual(640);

  const turn = r1.mul(Math.PI * 2);
  // Thrown in a dozen jets of unlike height, because an even ring of drops reads as a fountain.
  const jet = floor(r1.mul(13));
  const jetTurn = jet.add(r2.sub(0.5).mul(0.7)).div(13).mul(Math.PI * 2).add(seed.mul(6));
  const jetHigh = fract(sin(jet.add(seed.mul(91)).mul(78.233)).mul(43758.5453)).mul(0.9).add(0.35);
  const out = vec3(cos(jetTurn), 0, sin(jetTurn));
  const around = vec3(r2, r3, r4).sub(0.5);

  const fishAt = (t) => A.xyz.add(B.xyz.mul(t)).sub(vec3(0, B.w.mul(t).mul(t).mul(0.5), 0));
  const fishSpeed = (t) => B.xyz.sub(vec3(0, B.w.mul(t), 0));

  // The film that runs off the tail is born again each picture just behind it, because it never gets far.
  const film = last.and(flight).and(n.lessThan(760));
  const born = flight.select(
    crown.or(gout).select(r3.mul(0.07), rope.select(r3.mul(r3).mul(0.34), film.select(waterTime.sub(A.w).sub(r3.mul(0.09)).max(0), r3.mul(r3).mul(1.7).add(0.05)))),
    last.and(flight.not()).select(float(0), r3.mul(0.05)),
  );
  const tailAt = fishAt(born).sub(normalize(fishSpeed(born)).mul(length).mul(mix(float(0.15), float(0.52), r4)));
  const sideways = normalize(cross(fishSpeed(born), vec3(0, 1, 0)).add(vec3(0.001, 0, 0)));

  const startLeave = crown.or(gout).select(
    A.xyz.add(out.mul(r2.mul(0.07).add(0.04))),
    rope.select(fishAt(born).sub(vec3(0, r4.mul(0.12), 0)).add(around.mul(0.07)), tailAt.add(around.mul(0.045))),
  );
  const goLeave = crown.select(
    out.mul(r4.mul(1.25).add(0.3)).add(vec3(0, r2.mul(r2).mul(1.8).add(1.4).add(jetHigh.mul(2.9)).mul(r4.mul(0.4).add(0.65)), 0)),
    gout.select(
      out.mul(r4.mul(0.3)).add(vec3(0, r2.mul(3.6).add(1.2), 0)),
      rope.select(
        fishSpeed(born).mul(r4.mul(0.5).add(0.25)).add(around.mul(0.3)),
        fishSpeed(born).mul(r2.mul(0.45).add(0.3)).add(around.mul(0.7)).add(sideways.mul(sin(born.mul(23)).mul(0.8))),
      ),
    ),
  );

  const along = normalize(vec3(B.x, 0, B.z).add(vec3(0.001, 0, 0.0004)));
  const flat = vec3(cos(turn), 0, sin(turn));
  const startLand = A.xyz.add(along.mul(r2.sub(0.5).mul(length))).add(flat.mul(r4.mul(0.07)));
  const hard = slap.select(float(0.7), float(1));
  const goLand = crown.or(gout).select(
    flat.mul(r4.mul(1.1).add(0.35)).add(vec3(0, r2.mul(r2).mul(1.7).add(0.4).add(jetHigh.mul(0.8)), 0)),
    flat.mul(r4.mul(r4).mul(1.3)).add(vec3(0, r3.mul(r4).mul(2.6).add(0.3), 0)),
  ).mul(hard);

  const ring = last.and(flight.not());
  const clump = rope.and(n.lessThan(470)).and(flight);
  const age = waterTime.sub(A.w).sub(born);
  const start = flight.select(startLeave, startLand);
  const go = flight.select(goLeave, goLand);
  const t = age.max(0);
  const spread = length.mul(0.35).add(t.mul(r4.mul(0.45).add(0.35))).add(r2.mul(0.09));
  const ringAt = A.xyz.add(flat.mul(spread)).add(vec3(0, 0.03, 0));
  const axis = axes.element(slot).xyz;
  const spray = normalize(around.add(vec3(0.001, 0.12, 0)));
  const atEye = n.lessThan(34);
  const goBurst = atEye.select(B.xyz.mul(r2.mul(1.1).add(0.35)).add(spray.mul(r4.mul(0.55).add(0.25))), spray.mul(r2.mul(r2).mul(1.9).add(0.35)).add(vec3(0, r4.mul(0.5), 0)));
  const startBurst = A.xyz.add(axis.mul(fract(r2.mul(7.3).add(r4)).sub(0.5).mul(length))).add(spray.mul(r3.mul(r3).mul(0.14).add(0.03)));
  const goAll = burst.select(goBurst, go);
  const centre = burst.select(startBurst, ring.select(ringAt, start)).add(ring.and(burst.not()).select(vec3(0), goAll.mul(t))).sub(vec3(0, ring.and(burst.not()).select(float(0), t.mul(t).mul(GRAVITY * 0.5)), 0));
  const velocity = ring.and(burst.not()).select(flat.mul(0.3), goAll.sub(vec3(0, t.mul(GRAVITY), 0)));

  const thread = burst.and(n.mod(5).lessThan(1));
  const born2 = smoothstep(0, 0.012, age).mul(waterTime.lessThan(A.w.add(born)).select(float(0), float(1))).mul(A.w.add(born).lessThanEqual(end).select(float(1), float(0)));
  const gone = smoothstep(-0.02, 0.05, centre.y.sub(slap.select(A.y.sub(1.4), float(POOL))));
  const life = ring.select(r3.mul(0.9).add(0.7), gout.select(r3.mul(0.4).add(0.5), clump.select(r3.mul(0.3).add(0.3), float(2.4))));
  const plain = born2.mul(ring.or(slap).select(float(1), gone)).mul(smoothstep(life, life.mul(0.55), age))
    .mul(slap.select(smoothstep(-0.1, 0, centre.y.sub(A.y)).mul(last.select(float(0), float(1))), float(1)));
  const spattered = smoothstep(r3.mul(0.6).add(0.45), r3.mul(0.3).add(0.2), age).mul(n.lessThan(336).select(float(1), float(0))).mul(smoothstep(0.12, 0.3, cameraPosition.sub(centre).length()));
  const alive = burst.select(spattered.mul(smoothstep(-0.001, 0.0, age)), plain);

  const eye = cameraPosition.sub(centre);
  const far = eye.length();
  const thrown = flight.and(crown);
  const small = r4.mul(r4).mul(r4).mul(rope.or(thrown).select(float(0.02), float(0.011))).add(rope.or(thrown).select(float(0.0055), float(0.0028)));
  const soft = gout.or(clump).and(burst.not()).or(haze);
  const bead3 = n.lessThan(130).select(fract(r4.mul(9.1)).pow(3).mul(0.019).add(0.0045), r4.mul(0.0018).add(0.0014));
  const haze = burst.and(n.greaterThanEqual(320)).and(n.lessThan(336));
  const size = burst.select(haze.select(t.mul(0.35).add(r4.mul(0.07)).add(0.06), thread.select(float(0.0065), bead3)),
    gout.select(t.mul(0.3).add(0.06).add(r4.mul(0.09)).mul(slap.select(float(0.6), float(1))), clump.select(t.mul(0.07).add(0.03).add(r4.mul(0.035)), ring.select(r4.mul(r4).mul(0.05).add(0.012), small))));
  const wide = max(size, far.mul(pixelAtOne).mul(0.9));
  const faint = size.div(wide);
  const lengthwise = normalize(velocity.add(vec3(0, 0.0001, 0)));
  const side = normalize(cross(lengthwise, eye));
  const stretched = burst.select(velocity.length().mul(thread.select(float(0.058), float(0.012))), velocity.length().mul(rope.or(thrown).select(float(0.03), film.select(float(0.02), float(0.009)))));
  const long = soft.select(wide.mul(1.9), max(wide, stretched));
  const card = centre.add(side.mul(positionGeometry.x).mul(wide)).add(lengthwise.mul(positionGeometry.y).mul(long));
  const lying = centre.add(vec3(positionGeometry.x.mul(wide), 0, positionGeometry.y.mul(wide).mul(1.3)));
  const position = alive.greaterThan(0).select(ring.and(burst.not()).select(lying, card), A.xyz);

  const corner = varying(positionGeometry.xy);
  const vSoft = varying(soft.or(ring.and(burst.not())).select(float(1), float(0)));
  const vNear = varying(smoothstep(2.0, 1.1, far));
  const vHaze = varying(haze.select(float(1), float(0)));
  const vSeed = varying(r4.add(r1.mul(5)));
  const vAge = varying(t);
  const vAlpha = varying(alive.mul(soft.select(burst.select(float(0.13), float(0.3)), ring.and(burst.not()).select(float(0.55), faint.sqrt().mul(wide.div(long).pow(0.22)).mul(r2.mul(0.5).add(0.5))))));
  const toEye = varying(normalize(eye.negate()));
  const forward = pow(saturate(dot(toEye, sunWorld)), float(4));

  const torn = noise(corner.mul(1.3).add(vec2(vSeed.mul(7), vAge.mul(0.5)))).r;
  const froth = noise(corner.mul(3.1).add(vec2(vSeed.mul(3), vAge.mul(-0.9)))).a;
  const puff = smoothstep(0.5, 0.12, corner.length()).mul(smoothstep(0.48, 0.68, torn.add(froth.sub(0.5).mul(1.1))));
  // Clear in the middle and dark at the rim, because near the eye a flat bright fleck reads as paper.
  const rimmed = smoothstep(0.24, 0.45, corner.length());
  const point = smoothstep(0.17, 0.05, corner.sub(vec2(-0.1, 0.12)).length());
  const bead = smoothstep(0.5, 0.38, corner.length()).mul(mix(corner.x.abs().mul(1.2).add(0.55), rimmed.mul(0.7).add(0.16).add(point), vNear));
  const clear = smoothstep(0, 0.05, positionView.z.sub(viewZAt(screenUV)));
  // Round and even, because the torn noise of the crown breaks up into black specks this close.
  const smoke = smoothstep(0.5, 0.0, corner.length()).pow(2);
  const alpha = mix(mix(bead, puff.mul(clear), vSoft), smoke, vHaze).mul(vAlpha);

  const sun = uniform(sunColor.clone());
  // Sparks, because each drop catches the sun only now and then as it tumbles.
  const flash = pow(saturate(sin(vAge.mul(31).add(vSeed.mul(47)))), float(12)).mul(float(1).sub(vSoft)).mul(1.6);
  // Mostly white, because water gives back what is round it and only its sparks take the colour of the sun.
  const light = sun.mul(forward.mul(0.9).add(flash)).add(vec3(0.42, 0.55, 0.62)).add(vSoft.mul(0.08));

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: 2 });
  material.positionNode = position;
  const glassy = light.mul(mix(float(0.85), float(0.2), rimmed.mul(smoothstep(-0.35, 0.3, corner.y.negate())))).add(sun.mul(0.5).add(0.9).mul(point));
  material.colorNode = mix(light, glassy, vNear.mul(float(1).sub(vSoft)));
  material.opacityNode = alpha;
  material.alphaTest = 0.004;
  material.mrtNode = ownSpeed(position, position.sub(velocity.mul(1 / 60)));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { frustumCulled: false, renderOrder: 4, visible: false });

  let list = [];
  const write = () => {
    list.forEach((s, k) => {
      from.array[k].set(...s.at, s.time);
      speed.array[k].set(...s.velocity, s.gravity);
      more.array[k].set(s.type, s.end, s.length, s.seed);
      axes.array[k].set(...(s.along ?? [1, 0, 0]), 0);
    });
    geometry.instanceCount = list.length * EACH;
    mesh.visible = list.length > 0;
  };

  return {
    mesh,
    // `at` and `velocity` in the world; `time` is the day's; `key` names the fish, so that its stream can be ended.
    add({ type, at, velocity, gravity = 0, time, length = 0.5, seed = 0.5, key, along }) {
      list.push({ type, at, velocity, gravity, time, length, seed, key, along, end: 1e6 });
      if (list.length > SLOTS) list.shift();
    },
    end(key, time) {
      for (const s of list) if (s.key === key) s.end = Math.min(s.end, time);
    },
    update(time) {
      list = list.filter((s) => time - s.time < LASTS[s.type]);
      write();
    },
    clear() {
      list = [];
      write();
    },
  };
}
