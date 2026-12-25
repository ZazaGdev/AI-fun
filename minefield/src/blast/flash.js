import { BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial, PointLight, Sphere, Vector3, Vector4 } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, float, mix, mx_noise_float, positionGeometry, screenUV, smoothstep, step, uniform, varying, vec3, vec4 } from 'three/tsl';
import { SOIL } from '../field/layout.js';
import { clockNow } from '../picture/frame.js';

export const WHITE_FOR = 2 / 60;
export const CORE_FOR = 0.12;
export const LIGHT_FOR = 0.16;
export const LIGHTS = 2;
export const RADIUS = 0.3;
const PEAK = 5;
const REACH = 4.5;
// So that a moment reached by adding up sixtieths does not count as one picture earlier than it is.
const EARLY = 1e-6;

const aged = (blast, now) => now - blast.at + EARLY;

export const flashOf = (blasts, now) => blasts.findLast((blast) => aged(blast, now) >= 0 && aged(blast, now) < CORE_FOR) ?? null;

export function lightsAt(blasts, now) {
  return blasts.filter((blast) => aged(blast, now) >= 0 && aged(blast, now) < LIGHT_FOR)
    .slice(-LIGHTS).reverse()
    .map((blast) => {
      const age = aged(blast, now);
      const left = age < WHITE_FOR ? 1 : 0.65 * (1 - (age - WHITE_FOR) / (LIGHT_FOR - WHITE_FOR)) ** 1.5;
      return { x: blast.x, z: blast.z, power: PEAK * blast.strength * left, warm: Math.min(1, age / CORE_FOR) };
    });
}

export function createFlash(picture) {
  const at = uniform(new Vector4(0, 0, 0, -10));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.boundingSphere = new Sphere(new Vector3(), 12);

  const age = clockNow.sub(at.w).add(EARLY).max(0);
  const white = step(age, WHITE_FOR);
  const cooled = age.sub(WHITE_FOR).div(CORE_FOR - WHITE_FOR).clamp(0, 1);
  const radius = mix(mix(float(RADIUS * 0.66), float(RADIUS), cooled.sqrt()), float(RADIUS), white);
  const local = positionGeometry.xy;
  const seen = cameraViewMatrix.mul(vec4(at.xyz, 1)).xyz.add(vec3(local.mul(radius), 0));
  const corner = varying(local);
  const viewZ = varying(seen.z);
  const own = vec3(corner.mul(2.7), at.x.mul(7).add(at.z.mul(13)));
  const ragged = mx_noise_float(own.add(vec3(0, 0, age.mul(9))));
  const grain = mx_noise_float(own.mul(2.9).add(vec3(0, age.mul(-6), 0)));
  const body = float(1).sub(corner.length()).add(ragged.mul(0.55)).add(grain.mul(0.3));
  // Torn by the earth in it as it cools, because an even disc of fire reads as a film's fire ball.
  const solid = smoothstep(0.02, 0.3, body.sub(cooled.mul(0.35)));
  const heart = smoothstep(0.1, 0.75, body.add(grain.mul(0.4)).sub(cooled.mul(0.5)));
  const orange = mix(vec3(1.5, 0.42, 0.05), vec3(0.16, 0.016, 0.004), cooled);
  const fire = mix(orange.mul(0.22), orange, heart);
  const color = mix(fire, vec3(9, 7.6, 5.4), white);
  const hidden = smoothstep(-0.03, 0.03, picture.viewDepth(screenUV).add(viewZ));

  const material = new MeshBasicNodeMaterial();
  material.vertexNode = cameraProjectionMatrix.mul(vec4(seen, 1));
  material.colorNode = color;
  const burst = smoothstep(1, 0.45, corner.length().add(ragged.mul(0.45)).add(grain.mul(0.3)));
  // Faded out inside the quad's own edge, because otherwise the flash is a white square.
  const inside = smoothstep(1, 0.8, corner.length());
  material.opacityNode = mix(solid.mul(float(1).sub(cooled.mul(cooled))), burst, white).mul(inside).mul(hidden).mul(step(age, CORE_FOR));
  Object.assign(material, { transparent: true, depthTest: false, depthWrite: false, fog: false });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  // Over the dust and under the plume, so that the plume's dark clots hide part of it.
  mesh.renderOrder = 0.5;
  picture.addAir(mesh);

  // Never taken out or hidden, because a change in the number of lights builds every material anew.
  const lights = Array.from({ length: LIGHTS }, () => new PointLight(0xffffff, 0, REACH, 2));
  for (const light of lights) light.position.set(0, SOIL + 0.25, 0);

  return {
    lights,
    drawn: () => mesh.visible,
    warm() {
      mesh.visible = true;
    },
    update({ blasts, now }) {
      const blast = flashOf(blasts, now);
      mesh.visible = blast !== null;
      if (blast) at.value.set(blast.x, SOIL + 0.09, blast.z, blast.at);
      const lit = lightsAt(blasts, now);
      lights.forEach((light, i) => {
        const one = lit[i];
        light.intensity = one?.power ?? 0;
        if (!one) return;
        light.position.set(one.x, SOIL + 0.25, one.z);
        light.color.setRGB(1, 0.72 - 0.3 * one.warm, 0.45 - 0.29 * one.warm);
      });
    },
  };
}
