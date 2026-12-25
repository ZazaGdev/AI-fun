import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, cos, float, mix, mx_noise_float, positionGeometry, screenUV, sin, smoothstep, step, varying, vec2, vec3, vec4 } from 'three/tsl';
import { createRandom } from '../rules/random.js';
import { clockNow, sunWorld } from '../picture/frame.js';
import { PER_SIDE } from './heaps.js';
import { windNode } from './blades.js';
import { landsAt } from '../play/motion.js';
import { NEVER } from './falling.js';

export const LIFE = 0.8;
const EACH = 30;
const SLOTS = 2 * PER_SIDE;

// One quad a puff, standing towards the eye. Its own pass has no depth, so it is hidden behind things by hand.
export function createDust(picture) {
  const count = SLOTS * EACH;
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const land = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const own = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const random = createRandom(9100);
  for (let i = 0; i < count; i++) {
    land.array[i * 4 + 3] = NEVER;
    own.array.set([random() * Math.PI * 2, random(), 0.35 + random() * 0.65, random()], i * 4);
  }
  geometry.setAttribute('dLand', land);
  geometry.setAttribute('dOwn', own);
  geometry.instanceCount = count;
  geometry.boundingSphere = new Sphere(new Vector3(), 10);

  const at = attribute('dLand', 'vec4');
  const one = attribute('dOwn', 'vec4');
  const age = clockNow.sub(at.w);
  const alive = step(0, age).mul(step(age, LIFE));
  const lived = age.div(LIFE).clamp(0, 1);
  // From just outside the sod's edge, because anything under the sod is never seen, and slowing as pushed air does.
  const out = float(0.26).add(one.y.mul(0.09)).add(one.z.mul(0.28).mul(float(1).sub(age.max(0).mul(-6).exp())));
  const wind = windNode(at.x, at.z, clockNow);
  const centre = at.xyz.add(vec3(cos(one.x).mul(out), age.max(0).mul(one.w.mul(0.16)).add(one.y.mul(0.06)), sin(one.x).mul(out)))
    .add(vec3(wind.x, 0, wind.z).mul(age.max(0).mul(0.6)));
  const size = mix(float(0.08), float(0.22), lived.sqrt()).mul(one.z.mul(0.5).add(0.7)).mul(alive);
  const seen = cameraViewMatrix.mul(vec4(centre, 1)).xyz.add(vec3(positionGeometry.xy.mul(vec2(1.15, 0.75)).mul(size), 0));

  const corner = varying(positionGeometry.xy);
  const mine = varying(vec4(lived, one.w, alive, one.x));
  const viewZ = varying(seen.z);
  const radius = corner.length();
  const turning = mine.w.mul(7).add(mine.x.mul(1.5));
  const ragged = mx_noise_float(vec3(corner.mul(2.3), turning));
  const grain = mx_noise_float(vec3(corner.mul(6.5), turning.add(3.1)));
  // Torn into wisps, because a round soft disc reads as a lens out of focus and not as dust.
  const body = smoothstep(1, 0.1, radius.add(ragged.mul(0.55))).mul(ragged.mul(0.9).add(grain.mul(0.8)).add(0.85).clamp(0, 1.4));
  const fade = smoothstep(0, 0.07, mine.x).mul(float(1).sub(mine.x).pow(1.4));
  // Soft against whatever stands behind, so that no edge shows where a puff meets the ground.
  const soft = smoothstep(0, 0.07, picture.viewDepth(screenUV).add(viewZ));
  const sunView = cameraViewMatrix.mul(vec4(sunWorld, 0)).xyz;
  // A ball's own facing, so that the side towards the low sun is bright and the other in shade.
  const facing = vec3(corner, float(1).sub(corner.dot(corner)).max(0).sqrt());
  const lit = facing.dot(sunView).mul(0.5).add(0.5).pow(2);
  const color = mix(vec3(0.075, 0.056, 0.042), vec3(0.36, 0.235, 0.125), lit).mul(mine.y.mul(0.3).add(0.85));

  const material = new MeshBasicNodeMaterial();
  material.vertexNode = cameraProjectionMatrix.mul(vec4(seen, 1));
  material.colorNode = color;
  material.colorNode = color;
  material.opacityNode = body.mul(fade).mul(soft).mul(mine.z).mul(0.44);
  Object.assign(material, { transparent: true, depthTest: false, depthWrite: false, fog: false });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  picture.addAir(mesh);

  const written = new Array(SLOTS).fill(null);
  const taken = new Array(SLOTS);
  return {
    warm() {
      mesh.visible = true;
    },
    update({ moves, now }) {
      taken.fill(null);
      let flying = false;
      for (const move of moves.values()) {
        taken[move.index] = move;
        const since = now - landsAt(move);
        if (since >= 0 && since <= LIFE) flying = true;
      }
      let changed = false;
      for (let slot = 0; slot < SLOTS; slot++) {
        const move = taken[slot];
        if (written[slot] === move) continue;
        written[slot] = move;
        changed = true;
        const where = move?.slot.position;
        const values = move ? [where.x, Math.max(0.03, where.y), where.z, landsAt(move)] : [0, 0, 0, NEVER];
        for (let k = 0; k < EACH; k++) land.array.set(values, (slot * EACH + k) * 4);
      }
      if (changed) land.needsUpdate = true;
      mesh.visible = flying;
    },
  };
}
