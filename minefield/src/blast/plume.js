import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, cos, exp, float, mix, mx_noise_float, positionGeometry, screenUV, sin, smoothstep, step, varying, vec2, vec3, vec4 } from 'three/tsl';
import { SOIL } from '../field/layout.js';
import { clockNow, sunWorld } from '../picture/frame.js';
import { createRandom } from '../rules/random.js';
import { MOST_BLASTS } from './earth.js';
import { GRAVITY } from './script.js';

export const PLUME_LIFE = 0.45;
export const BREAKS = [0.14, 0.26];
// Never drawn closer in front of anything than this once torn, because low over plates and grass it reads as a stain.
export const CLEAR = 0.3;
const SHARDS = 3;
const FINGERS = 11;
const KNOTS = 24;
const EACH = FINGERS * KNOTS * SHARDS;

// Because pieces alone cannot fill the core of a finger: seen from the usual camera they are a few specks.
export function createPlume(picture) {
  const count = MOST_BLASTS * EACH;
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const make = () => new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const buffers = { pBase: make(), pWay: make(), pOwn: make(), pShard: make() };
  for (const [name, buffer] of Object.entries(buffers)) geometry.setAttribute(name, buffer);
  geometry.instanceCount = count;
  geometry.boundingSphere = new Sphere(new Vector3(), 12);

  const base = attribute('pBase', 'vec4');
  const way = attribute('pWay', 'vec4');
  const own = attribute('pOwn', 'vec4');
  const shard = attribute('pShard', 'vec4');
  const age = clockNow.sub(base.w).max(0);
  const torn = step(shard.y, age);
  const since = age.sub(shard.y).max(0);
  const here = mix(step(shard.x, 0.5), float(1), torn);
  const alive = step(base.w, clockNow).mul(step(age, PLUME_LIFE)).mul(step(0.001, way.z)).mul(here);
  const lean = way.y;
  const heading = way.x;
  const drag = way.w.max(0.001);
  const velocity = vec3(sin(lean).mul(cos(heading)), cos(lean), sin(lean).mul(sin(heading))).mul(way.z);
  const terminal = float(-GRAVITY).div(drag);
  const kept = exp(age.mul(drag).negate());
  const share = kept.oneMinus().div(drag);
  const flight = base.xyz.add(vec3(velocity.x.mul(share), terminal.mul(age).add(velocity.y.sub(terminal).mul(share)), velocity.z.mul(share)));
  const part = vec3(cos(shard.z), sin(shard.w), sin(shard.z)).mul(torn).mul(since.mul(0.9).add(0.035));
  const centre = flight.add(part).sub(vec3(0, since.mul(since).mul(9), 0));
  const speed = velocity.mul(kept).add(vec3(0, terminal.mul(kept.oneMinus()).sub(since.mul(18)), 0));

  const s = own.x;
  const side = vec3(own.z, 0, own.w).mul(age.mul(2).add(0.25));
  const seen = cameraViewMatrix.mul(vec4(centre.add(side), 1)).xyz;
  const run = cameraViewMatrix.mul(vec4(speed, 0)).xy;
  const axis = run.add(vec2(0, 0.001)).normalize();
  const across = vec2(axis.y, axis.x.negate());
  const left = smoothstep(shard.y, PLUME_LIFE, age).oneMinus();
  const smaller = mix(float(1), left.mul(0.45).add(0.12), torn);
  const wide = mix(float(0.19), float(0.065), s).mul(age.mul(1.6).add(0.55)).mul(own.y.mul(0.6).add(0.7)).mul(smaller).mul(alive);
  const long = wide.mul(run.length().div(5).clamp(0, 1.2).add(1.1));
  const corner = axis.mul(positionGeometry.y.mul(long)).add(across.mul(positionGeometry.x.mul(wide)));
  const placed = seen.add(vec3(corner, 0));

  const local = varying(positionGeometry.xy);
  const mine = varying(vec4(age, own.y.add(shard.x.mul(0.31)), alive, s));
  const loose = varying(torn);
  const viewZ = varying(placed.z);
  // Turned as the quad is, so that the sun's side stays the same side however the clot flies.
  const quadAxis = varying(axis);
  const turning = mine.y.mul(31).add(mine.x.mul(3));
  const ragged = mx_noise_float(vec3(local.mul(vec2(2.6, 1.7)), turning));
  const grain = mx_noise_float(vec3(local.mul(vec2(8, 5.5)), turning.add(5.3)));
  // Holes that open as it ages and towards the top, with a sharp border, because a soft one reads as smoke.
  const holes = mine.x.div(PLUME_LIFE).pow(1.5).mul(0.55).add(mine.w.mul(0.35));
  const body = float(1).sub(local.length()).add(ragged.mul(0.6)).add(grain.mul(0.45)).sub(holes);
  const edge = smoothstep(0.12, 0.2, body);
  const gap = picture.viewDepth(screenUV).add(viewZ);
  const clear = step(mix(float(0), float(CLEAR), loose), gap);
  const sunSide = cameraViewMatrix.mul(vec4(sunWorld, 0)).xyz.xy.normalize();
  const screen = vec2(quadAxis.y, quadAxis.x.negate()).mul(local.x).add(quadAxis.mul(local.y));
  const crumb = mx_noise_float(vec3(local.mul(vec2(19, 13)), turning.add(9.1)));
  const lit = smoothstep(-0.55, 0.85, screen.dot(sunSide).add(grain.mul(0.6)).add(crumb.mul(0.45)));
  const color = mix(vec3(0.008, 0.0062, 0.0048), vec3(0.14, 0.086, 0.046), lit).mul(crumb.mul(0.45).add(ragged.mul(0.4)).add(1)).mul(mix(float(0.6), float(1.1), mine.w));

  const material = new MeshBasicNodeMaterial();
  material.vertexNode = cameraProjectionMatrix.mul(vec4(placed, 1));
  material.colorNode = color;
  material.opacityNode = edge.mul(clear).mul(mine.z);
  Object.assign(material, { transparent: true, depthTest: false, depthWrite: false, fog: false });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  // Over the air and the dust, which would otherwise wash the dark earth out.
  mesh.renderOrder = 1;
  picture.addAir(mesh);

  const written = new Array(MOST_BLASTS).fill(null);
  function write(slot, blast) {
    written[slot] = blast;
    const random = createRandom(blast ? 9700 + blast.square : 1);
    for (let knot = 0; knot < FINGERS * KNOTS; knot++) {
      const at = (slot * EACH + knot * SHARDS) * 4;
      const finger = blast?.fingers[Math.floor(knot / KNOTS)];
      if (!finger) {
        buffers.pWay.array.fill(0, at, at + SHARDS * 4);
        continue;
      }
      const s = 0.12 + 0.88 * (((knot % KNOTS) + random()) / KNOTS) ** 1.2;
      const start = [blast.x, SOIL + 0.05, blast.z, blast.at + (1 - s) * 0.05];
      const way = [finger.heading + (random() - 0.5) * 0.08, finger.lean + (random() - 0.5) * 0.08, finger.speed * s * blast.strength ** 0.3, finger.drag];
      const one = [s, random(), (random() - 0.5) * finger.width * 1.2, (random() - 0.5) * finger.width * 1.2];
      const breaks = BREAKS[0] + random() * (BREAKS[1] - BREAKS[0]);
      const turn = random() * Math.PI * 2;
      for (let j = 0; j < SHARDS; j++) {
        const into = at + j * 4;
        buffers.pBase.array.set(start, into);
        buffers.pWay.array.set(way, into);
        buffers.pOwn.array.set(one, into);
        buffers.pShard.array.set([j, breaks, turn + (j * Math.PI * 2) / SHARDS, (random() - 0.5) * 3], into);
      }
    }
    for (const buffer of Object.values(buffers)) buffer.needsUpdate = true;
  }

  return {
    drawn: () => mesh.visible,
    warm() {
      mesh.visible = true;
    },
    update({ blasts, now }) {
      for (let slot = 0; slot < MOST_BLASTS; slot++) if (written[slot] !== (blasts[slot] ?? null)) write(slot, blasts[slot] ?? null);
      mesh.visible = blasts.some((blast) => now >= blast.at && now - blast.at <= PLUME_LIFE);
    },
  };
}
