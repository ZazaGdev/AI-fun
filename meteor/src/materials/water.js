import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cos, float, fract, max, mix, normalize, positionWorld, sin, smoothstep, step, texture, transformNormalToView, uniform, varying, vec2, vec3 } from 'three/tsl';
import { lampLight } from './lamplight.js';

// The fountain's water. Every movement is a formula of the event's time, so that a replay shows the same splashes.
export function createWaterMaterials(fields, pieces, middle, falls) {
  const time = uniform(0);
  const nodes = pieces.nodes();
  const extra = varying(attribute('extra', 'vec4'));
  const p = positionWorld;
  const n = normalize(nodes.normal);

  const pool = new MeshStandardNodeMaterial();
  pool.positionNode = nodes.position();
  let slope = texture(fields.chop, p.xz.mul(0.55).add(vec2(time.mul(0.021), time.mul(0.013)))).yz.mul(0.0006)
    .add(texture(fields.chop, p.xz.mul(1.9).sub(vec2(time.mul(0.047), time.mul(0.031)))).yz.mul(0.00022));
  let foam = float(0);
  const lower = step(extra.w, 1);
  for (const [angle, out] of falls) {
    const from = p.xz.sub(vec2(middle.x + Math.cos(angle) * out, middle.z + Math.sin(angle) * out));
    const far = from.length().max(0.03);
    const wave = cos(far.mul(26).sub(time.mul(11)).add(angle * 7)).mul(far.mul(-3).exp()).mul(0.085);
    slope = slope.add(from.div(far).mul(wave).mul(lower));
    const boil = sin(p.x.mul(61).add(time.mul(17))).mul(sin(p.z.mul(53).sub(time.mul(13)))).mul(0.5).add(0.5);
    foam = max(foam, smoothstep(0.2, 0.03, far).mul(boil.mul(0.6).add(0.4)).mul(lower));
  }
  const flat = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
  pool.colorNode = mix(vec3(0.012, 0.028, 0.026), vec3(0.55, 0.6, 0.62), foam);
  pool.roughnessNode = mix(float(0.04), float(0.6), foam);
  pool.metalnessNode = float(0);
  pool.normalNode = transformNormalToView(flat);
  pool.emissiveNode = lampLight(fields, p, flat).irradiance.mul(0.02);

  const fall = new MeshStandardNodeMaterial();
  fall.transparent = true;
  fall.depthWrite = false;
  const sway = (at) => at.add(vec3(sin(at.y.mul(23).sub(time.mul(13))), 0, cos(at.y.mul(19).sub(time.mul(11)))).mul(0.007));
  fall.positionNode = nodes.position(sway);
  const beads = sin(extra.w.mul(46).sub(time.mul(17)).add(extra.y.mul(9))).mul(0.5).add(0.5);
  const torn = sin(extra.w.mul(113).sub(time.mul(31)).add(fract(extra.y.mul(3.7)).mul(20))).mul(0.5).add(0.5);
  fall.colorNode = vec3(0.6, 0.68, 0.72);
  fall.roughnessNode = float(0.08);
  fall.metalnessNode = float(0);
  fall.normalNode = transformNormalToView(n);
  fall.opacityNode = beads.mul(0.35).add(torn.mul(extra.w).mul(0.3)).add(0.22).mul(float(1).sub(smoothstep(0.85, 1, extra.w).mul(0.5)));
  // Falling water scatters the sky's light on its way through, which a plain transparent surface would lose.
  fall.emissiveNode = vec3(0.16, 0.19, 0.22).mul(beads.add(0.4)).add(lampLight(fields, p, n).irradiance.mul(0.2));

  return { pool, fall, update(now) { time.value = now; } };
}
