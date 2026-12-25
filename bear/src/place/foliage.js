import { LightingModel, MeshStandardNodeMaterial, Vector4 } from 'three/webgpu';
import { dot, float, max, normalize, positionViewDirection, pow, saturate, smoothstep, uniform, vec3 } from 'three/tsl';
import { pawPrints } from './ground.js';

export const headNear = uniform(new Vector4(0, 9, 0, 0));

class LeafLighting extends LightingModel {
  constructor(leaf) {
    super();
    this.leaf = leaf;
  }

  direct({ lightDirection, lightColor, reflectedLight }) {
    const { color, normal, thin } = this.leaf;
    const N = normalize(normal);
    const L = lightDirection;
    const V = positionViewDirection;
    const NL = dot(N, L);
    const front = saturate(NL.add(0.35).div(1.35));
    const back = saturate(NL.negate().add(0.2)).mul(0.35);
    const through = pow(saturate(dot(L.negate(), V)), float(5)).mul(thin).mul(1.5).add(back.mul(thin));
    const glow = color.mul(vec3(...(this.leaf.glow ?? [1.7, 1.8, 0.6])));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(color.mul(front).add(glow.mul(through))).mul(1 / Math.PI));
  }

  indirect(builder) {
    const { irradiance, reflectedLight } = builder.context;
    const { color, open } = this.leaf;
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(color).mul(open).mul(1 / Math.PI));
  }
}

export class LeafMaterial extends MeshStandardNodeMaterial {
  constructor(leaf) {
    super();
    this.leaf = leaf;
  }

  setupLightingModel() {
    return new LeafLighting(this.leaf);
  }

  customProgramCacheKey() {
    return `leaf-${this.id}`;
  }
}

export function pushed(at, height) {
  let push = vec3(0, 0, 0);
  const add = (centre, reach, weight) => {
    const away = at.xz.sub(centre);
    const far = away.length();
    const share = smoothstep(reach, float(reach).mul(0.35), far).mul(weight).mul(height);
    const out = away.div(max(far, 0.02)).mul(share);
    push = push.add(vec3(out.x.mul(0.13), share.mul(-0.09), out.y.mul(0.13)));
  };
  for (const print of pawPrints) add(print.xy.add(vec3(0, -0.07, 0).xy), 0.34, print.w);
  add(headNear.xz, 0.55, headNear.w);
  return push;
}
