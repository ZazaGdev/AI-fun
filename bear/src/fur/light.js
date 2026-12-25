import { LightingModel, MeshStandardNodeMaterial } from 'three/webgpu';
import { dot, exp, float, max, normalize, positionViewDirection, pow, saturate, sqrt, uniform, vec3 } from 'three/tsl';

export const furLook = {
  shade: uniform(1.05),
  spec: uniform(0.05),
  wide: uniform(0.5),
  back: uniform(0.85),
  sky: uniform(1.5),
  fill: uniform(0),
};

// Lit from before, because the sun behind paws held to the eyes would leave them black.
export function fillFur(amount) {
  furLook.sky.value = 1.5 + 0.5 * amount;
  furLook.fill.value = 1.7 * amount;
  furLook.back.value = 0.85 + 2 * amount;
}

const sine = (a, b) => sqrt(saturate(float(1).sub(dot(a, b).pow(2))));

class StrandLighting extends LightingModel {
  constructor(hair) {
    super();
    this.hair = hair;
  }

  direct({ lightDirection, lightColor, reflectedLight }) {
    const { color, tip, along, tangent, normal, shift, depth, gloss = 1 } = this.hair;
    const T = normalize(tangent);
    const N = normalize(normal);
    const L = lightDirection;
    const V = positionViewDirection;
    const NL = dot(N, L);
    const wrap = saturate(NL.add(0.45).div(1.45));
    const shade = exp(furLook.shade.negate().mul(float(1).sub(along)).mul(depth).div(max(NL, 0.36)));
    const diffuse = color.mul(sine(T, L)).mul(wrap).mul(shade).mul(1 / Math.PI);
    const H = normalize(L.add(V));
    const first = pow(sine(normalize(T.add(N.mul(shift.sub(0.1)))), H), float(140)).mul(furLook.spec);
    const second = pow(sine(normalize(T.add(N.mul(shift.add(0.16)))), H), float(22)).mul(furLook.wide);
    const shine = vec3(first).add(tip.mul(second)).mul(wrap).mul(shade).mul(along.mul(0.8).add(0.2));
    const through = pow(saturate(dot(L.negate(), V)), float(5)).mul(furLook.back)
      .mul(along.mul(along).add(0.04)).mul(sine(T, L));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuse.add(tip.mul(through))));
    reflectedLight.directSpecular.addAssign(lightColor.mul(shine).mul(gloss));
  }

  indirect(builder) {
    const { irradiance, reflectedLight } = builder.context;
    const { color, along, depth, open } = this.hair;
    const inside = along.mul(0.86).add(0.14);
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(color).mul(1 / Math.PI).mul(inside).mul(open).mul(furLook.sky));
    reflectedLight.indirectDiffuse.addAssign(vec3(1, 0.7, 0.42).mul(color).mul(inside).mul(furLook.fill));
  }
}

export class StrandMaterial extends MeshStandardNodeMaterial {
  constructor(hair) {
    super();
    this.hair = hair;
  }

  setupLightingModel() {
    return new StrandLighting(this.hair);
  }

  customProgramCacheKey() {
    return `strand-${this.id}`;
  }
}
