import { DoubleSide, LightingModel, MeshStandardNodeMaterial } from 'three/webgpu';
import { cameraViewMatrix, dot, float, mix, normalize, positionViewDirection, pow, saturate, uniform, vec3, vec4 } from 'three/tsl';

export const leafLook = {
  through: uniform(0.55),
  gloss: uniform(0.075),
  sky: uniform(1.0),
  sun: uniform(1.0),
};

const THROUGH_TINT = vec3(1.55, 1.3, 0.45);

class LeafLighting extends LightingModel {
  constructor(leaf) {
    super();
    this.leaf = leaf;
  }

  faced() {
    const n = normalize(this.leaf.normal);
    const towards = dot(n, positionViewDirection).greaterThanEqual(0).select(float(1), float(-1));
    return n.mul(towards);
  }

  direct({ lightDirection, lightColor, reflectedLight }) {
    const { color, shade } = this.leaf;
    const L = lightDirection;
    const V = positionViewDirection;
    const blade = this.faced();
    const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
    const N = normalize(mix(blade, up, 0.4));
    const front = saturate(dot(N, L).mul(0.82).add(0.18));
    const behind = saturate(dot(blade, L).negate());
    const glow = pow(saturate(dot(L, V).negate()), float(3)).mul(0.45);
    const through = color.mul(THROUGH_TINT).mul(behind.add(glow)).mul(leafLook.through);
    const half = normalize(L.add(V));
    const gloss = pow(saturate(dot(blade, half)), float(28)).mul(leafLook.gloss).mul(saturate(dot(blade, L).mul(3)));
    const sunned = lightColor.mul(shade).mul(leafLook.sun);
    reflectedLight.directDiffuse.addAssign(sunned.mul(color.mul(front).add(through)).mul(1 / Math.PI));
    reflectedLight.directSpecular.addAssign(sunned.mul(gloss));
  }

  indirect(builder) {
    const { irradiance, reflectedLight } = builder.context;
    const { color, shade } = this.leaf;
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(color).mul(1 / Math.PI).mul(shade.mul(0.9).add(0.1)).mul(leafLook.sky));
  }
}

export class LeafMaterial extends MeshStandardNodeMaterial {
  constructor(leaf) {
    super();
    this.leaf = leaf;
    this.side = DoubleSide;
    this.colorNode = leaf.color;
  }

  setupLightingModel() {
    return new LeafLighting(this.leaf);
  }

  customProgramCacheKey() {
    return `leaf-${this.id}`;
  }
}
