import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, cos, float, mix, mx_noise_float, positionGeometry, screenUV, sin, smoothstep, step, varying, vec2, vec3, vec4 } from 'three/tsl';
import { createRandom } from '../rules/random.js';
import { clockNow, sunWorld } from '../picture/frame.js';
import { PER_SIDE } from './heaps.js';
import { windNode } from './blades.js';
import { SOIL } from './layout.js';
import { landsAt } from '../play/motion.js';
import { NEVER } from './falling.js';

export const LIFE = 0.8;
export const BLAST_LIFE = 3;
const SLOTS = 2 * PER_SIDE;
const BLASTS = 10;

const LANDING = { seed: 9100, slots: SLOTS, each: 30, life: LIFE, from: 0.26, spread: [0.09, 0.28], slows: 6, rise: [0.16, 0.06], size: [0.08, 0.22], opacity: 0.44, dark: [0.075, 0.056, 0.042], lit: [0.36, 0.235, 0.125] };
// Because the air over a blast is not built yet: a low brown cloud stands in its place.
const BLAST = { seed: 9200, slots: BLASTS, each: 44, life: BLAST_LIFE, from: 0.06, spread: [0.14, 0.72], slows: 3.5, rise: [0.22, 0.22], size: [0.14, 0.46], opacity: 0.25, dark: [0.05, 0.036, 0.026], lit: [0.3, 0.195, 0.105] };

// One quad a puff, standing towards the eye. Its own pass has no depth, so it is hidden behind things by hand.
function createPuffs(picture, kind) {
  const count = kind.slots * kind.each;
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const land = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const own = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const random = createRandom(kind.seed);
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
  const alive = step(0, age).mul(step(age, kind.life));
  const lived = age.div(kind.life).clamp(0, 1);
  // From just outside the sod's edge, because anything under the sod is never seen, and slowing as pushed air does.
  const out = float(kind.from).add(one.y.mul(kind.spread[0])).add(one.z.mul(kind.spread[1]).mul(float(1).sub(age.max(0).mul(-kind.slows).exp())));
  const wind = windNode(at.x, at.z, clockNow);
  const centre = at.xyz.add(vec3(cos(one.x).mul(out), age.max(0).mul(one.w.mul(kind.rise[0])).add(one.y.mul(kind.rise[1])), sin(one.x).mul(out)))
    .add(vec3(wind.x, 0, wind.z).mul(age.max(0).mul(0.6)));
  const size = mix(float(kind.size[0]), float(kind.size[1]), lived.sqrt()).mul(one.z.mul(0.5).add(0.7)).mul(alive);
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
  const color = mix(vec3(...kind.dark), vec3(...kind.lit), lit).mul(mine.y.mul(0.3).add(0.85));

  const material = new MeshBasicNodeMaterial();
  material.vertexNode = cameraProjectionMatrix.mul(vec4(seen, 1));
  material.colorNode = color;
  material.opacityNode = body.mul(fade).mul(soft).mul(mine.z).mul(kind.opacity);
  Object.assign(material, { transparent: true, depthTest: false, depthWrite: false, fog: false });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  picture.addAir(mesh);

  const written = new Array(kind.slots).fill(null);
  return {
    mesh,
    put(slot, key, values) {
      if (written[slot] === key) return;
      written[slot] = key;
      const [x, y, z, at] = values ?? [0, 0, 0, NEVER];
      for (let k = 0; k < kind.each; k++) land.array.set([x, y, z, at], (slot * kind.each + k) * 4);
      land.needsUpdate = true;
    },
  };
}

export function createDust(picture) {
  const landing = createPuffs(picture, LANDING);
  const blown = createPuffs(picture, BLAST);
  const taken = new Array(SLOTS);
  return {
    blowing: () => blown.mesh.visible,
    warm() {
      landing.mesh.visible = true;
      blown.mesh.visible = true;
    },
    update({ moves, now, blasts }) {
      taken.fill(null);
      let flying = false;
      for (const move of moves.values()) {
        taken[move.index] = move;
        const since = now - landsAt(move);
        if (since >= 0 && since <= LIFE) flying = true;
      }
      for (let slot = 0; slot < SLOTS; slot++) {
        const move = taken[slot];
        const where = move?.slot.position;
        landing.put(slot, move, move && [where.x, Math.max(0.03, where.y), where.z, landsAt(move)]);
      }
      landing.mesh.visible = flying;
      for (let slot = 0; slot < BLASTS; slot++) {
        const blast = blasts[slot];
        blown.put(slot, blast, blast && [blast.x, SOIL + 0.06, blast.z, blast.at]);
      }
      blown.mesh.visible = blasts.some((blast) => now >= blast.at && now - blast.at <= BLAST_LIFE);
    },
  };
}
