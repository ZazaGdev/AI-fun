import { DataTexture, DepthTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, LightingModel, MeshStandardNodeMaterial, RepeatWrapping, Vector4 } from 'three/webgpu';
import { cameraFar, cameraNear, cameraPosition, dot, perspectiveDepthToViewZ, screenUV, viewportDepthTexture, float, mix, normalize, positionViewDirection, positionWorld, pow, reflect, saturate, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { NOISE_SIZE, waterNoise } from './water-noise.js';

// Seconds of the day, so that the falls stand still while the day does.
export const waterTime = uniform(0);
export const wading = [uniform(new Vector4(0, 9, 0, 9)), uniform(new Vector4(0, 9, 0, 9))];

// Of the picture's own kind of depth, because three's default is another and the copy is refused. One for all, so that it is copied once.
const depthCopy = viewportDepthTexture(screenUV, null, new DepthTexture(1, 1, FloatType));

export const viewZAt = (uv) => perspectiveDepthToViewZ(depthCopy.sample(uv).x, cameraNear, cameraFar);

export function makeNoise() {
  const made = new DataTexture(waterNoise(), NOISE_SIZE, NOISE_SIZE);
  Object.assign(made, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return (uv) => texture(made, uv);
}

// The banks and the sky it mirrors are written out, because the sky's own light has no trees in it.
export function mirrored(normal, noise) {
  const view = positionWorld.sub(cameraPosition).normalize();
  const ray = reflect(view, normal);
  const up = ray.y.abs();
  const patch = noise(vec2(ray.x.div(up.add(0.6)).mul(0.9), ray.z.div(up.add(0.6)).mul(0.35))).g;
  const sky = smoothstep(0.16, 0.46, up.add(patch.sub(0.5).mul(0.35)).sub(ray.x.abs().mul(0.45)));
  const banks = mix(vec3(0.008, 0.017, 0.007), vec3(0.085, 0.11, 0.032), smoothstep(0.35, 0.85, noise(vec2(ray.x.mul(1.7), up.mul(1.1))).r));
  const fresnel = pow(float(1).sub(saturate(dot(view.negate(), normal))), float(5)).mul(0.95).add(0.03);
  return { color: mix(banks, vec3(0.34, 0.46, 0.6), sky), fresnel };
}

class WaterLighting extends LightingModel {
  constructor(water) {
    super();
    this.water = water;
  }

  direct({ lightDirection, lightColor, reflectedLight }) {
    const { albedo, normal, thin = float(0), gloss = float(1) } = this.water;
    const N = normalize(normal);
    const L = lightDirection;
    const V = positionViewDirection;
    const wrap = saturate(dot(N, L).add(0.6).div(1.6));
    // Drops and froth let the low sun through towards the eye.
    const through = pow(saturate(dot(L.negate(), V)), float(4)).mul(thin);
    const half = normalize(L.add(V));
    const glint = pow(saturate(dot(N, half)), float(260)).mul(gloss).mul(pow(float(1).sub(saturate(dot(V, half))), float(5)).mul(0.9).add(0.06));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo.mul(wrap).add(through)).mul(1 / Math.PI));
    reflectedLight.directSpecular.addAssign(lightColor.mul(glint));
  }

  indirect(builder) {
    const { irradiance, reflectedLight } = builder.context;
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(this.water.albedo).mul(1.25 / Math.PI));
  }
}

export class WaterMaterial extends MeshStandardNodeMaterial {
  constructor(water, key) {
    super();
    this.water = water;
    this.key = key;
  }

  setupLightingModel() {
    return new WaterLighting(this.water);
  }

  customProgramCacheKey() {
    return `water-${this.key}`;
  }
}
