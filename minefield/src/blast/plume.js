import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, cos, exp, float, mix, mx_noise_float, positionGeometry, screenUV, sin, smoothstep, step, varying, vec2, vec3, vec4 } from 'three/tsl';
import { SOIL } from '../field/layout.js';
import { clockNow, sunWorld } from '../picture/frame.js';
import { createRandom } from '../rules/random.js';
import { MOST_BLASTS } from './earth.js';
import { GRAVITY } from './script.js';

export const PLUME_LIFE = 0.55;
const FINGERS = 11;
const KNOTS = 24;
const EACH = FINGERS * KNOTS;

// Because pieces alone cannot fill the core of a finger: seen from the usual camera they are a few specks.
export function createPlume(picture) {
  const count = MOST_BLASTS * EACH;
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const make = () => new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const buffers = { pBase: make(), pWay: make(), pOwn: make() };
  for (const [name, buffer] of Object.entries(buffers)) geometry.setAttribute(name, buffer);
  geometry.instanceCount = count;
  geometry.boundingSphere = new Sphere(new Vector3(), 12);

  const base = attribute('pBase', 'vec4');
  const way = attribute('pWay', 'vec4');
  const own = attribute('pOwn', 'vec4');
  const age = clockNow.sub(base.w).max(0);
  const alive = step(base.w, clockNow).mul(step(age, PLUME_LIFE)).mul(step(0.001, way.z));
  const lean = way.y;
  const heading = way.x;
  const drag = way.w.max(0.001);
  const velocity = vec3(sin(lean).mul(cos(heading)), cos(lean), sin(lean).mul(sin(heading))).mul(way.z);
  const terminal = float(-GRAVITY).div(drag);
  const kept = exp(age.mul(drag).negate());
  const share = kept.oneMinus().div(drag);
  const centre = base.xyz.add(vec3(velocity.x.mul(share), terminal.mul(age).add(velocity.y.sub(terminal).mul(share)), velocity.z.mul(share)));
  const speed = velocity.mul(kept).add(vec3(0, terminal.mul(kept.oneMinus()), 0));

  const s = own.x;
  const side = vec3(own.z, 0, own.w).mul(age.mul(2).add(0.25));
  const seen = cameraViewMatrix.mul(vec4(centre.add(side), 1)).xyz;
  const run = cameraViewMatrix.mul(vec4(speed, 0)).xy;
  const axis = run.add(vec2(0, 0.001)).normalize();
  const across = vec2(axis.y, axis.x.negate());
  const wide = mix(float(0.19), float(0.065), s).mul(age.mul(1.6).add(0.55)).mul(own.y.mul(0.6).add(0.7)).mul(alive);
  const long = wide.mul(run.length().div(5).clamp(0, 1.2).add(1.1));
  const corner = axis.mul(positionGeometry.y.mul(long)).add(across.mul(positionGeometry.x.mul(wide)));
  const placed = seen.add(vec3(corner, 0));

  const local = varying(positionGeometry.xy);
  const mine = varying(vec4(age, own.y, alive, s));
  const viewZ = varying(placed.z);
  const turning = mine.y.mul(31).add(mine.x.mul(3));
  const ragged = mx_noise_float(vec3(local.mul(vec2(2.6, 1.7)), turning));
  const grain = mx_noise_float(vec3(local.mul(vec2(8, 5.5)), turning.add(5.3)));
  // Holes that open as it ages and towards the top, with a sharp border, because a soft one reads as smoke.
  const torn = mine.x.div(PLUME_LIFE).pow(1.5).mul(0.9).add(mine.w.mul(0.35));
  const body = float(1).sub(local.length()).add(ragged.mul(0.6)).add(grain.mul(0.45)).sub(torn);
  const edge = smoothstep(0.1, 0.26, body);
  const fade = smoothstep(PLUME_LIFE, PLUME_LIFE * 0.55, mine.x);
  const soft = smoothstep(-0.02, 0.05, picture.viewDepth(screenUV).add(viewZ));
  const sunView = cameraViewMatrix.mul(vec4(sunWorld, 0)).xyz;
  const facing = vec3(local, float(1).sub(local.dot(local)).max(0).sqrt());
  const lit = facing.dot(sunView).add(grain.mul(0.8)).mul(0.5).add(0.5).clamp(0, 1).pow(2);
  const color = mix(vec3(0.009, 0.0065, 0.0045), vec3(0.085, 0.052, 0.028), lit).mul(ragged.mul(0.5).add(1)).mul(mix(float(0.55), float(1.1), mine.w));

  const material = new MeshBasicNodeMaterial();
  material.vertexNode = cameraProjectionMatrix.mul(vec4(placed, 1));
  material.colorNode = color;
  material.opacityNode = edge.mul(fade).mul(soft).mul(mine.z).mul(0.97);
  Object.assign(material, { transparent: true, depthTest: false, depthWrite: false, fog: false });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  // Over the stand-in dust, which would otherwise wash the dark earth out.
  mesh.renderOrder = 1;
  picture.addAir(mesh);

  const written = new Array(MOST_BLASTS).fill(null);
  function write(slot, blast) {
    written[slot] = blast;
    const random = createRandom(blast ? 9700 + blast.square : 1);
    for (let k = 0; k < EACH; k++) {
      const at = (slot * EACH + k) * 4;
      const finger = blast?.fingers[Math.floor(k / KNOTS)];
      if (!finger) {
        buffers.pWay.array.fill(0, at, at + 4);
        continue;
      }
      const s = 0.12 + 0.88 * (((k % KNOTS) + random()) / KNOTS) ** 1.2;
      buffers.pBase.array.set([blast.x, SOIL + 0.05, blast.z, blast.at + (1 - s) * 0.05], at);
      buffers.pWay.array.set([finger.heading + (random() - 0.5) * 0.08, finger.lean + (random() - 0.5) * 0.08, finger.speed * s * blast.strength ** 0.3, finger.drag], at);
      buffers.pOwn.array.set([s, random(), (random() - 0.5) * finger.width * 1.2, (random() - 0.5) * finger.width * 1.2], at);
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
