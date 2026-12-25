import { DoubleSide, LightingModel, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute, cameraViewMatrix, cos, cross, dot, float, fwidth, max, min, mix, mx_noise_float, normalize, positionViewDirection, positionWorld, pow, saturate, sin, smoothstep, step, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { RUST } from '../materials/library.js';
import { marked, sunWorld } from '../picture/frame.js';
import { HEIGHT, LENGTH } from './cloth.js';

export const EYELET = { in: 0.012, from: 0.014 };
const HEM = 0.0095;
const THREAD = 0.0022;
// Because the low sun and the tone mapping turn any brighter red into new paint, where this has stood outside for years.
const RED = [0.046, 0.0028, 0.0026];
const FADED = [0.082, 0.018, 0.012];
const TIP = 0.008;

const viewOf = (world) => cameraViewMatrix.mul(vec4(world, 0)).xyz;

class ClothLighting extends LightingModel {
  constructor(cloth) {
    super();
    this.cloth = cloth;
  }

  direct({ lightDirection, lightColor, reflectedLight }) {
    const { color, through, normal, brass } = this.cloth;
    const L = lightDirection;
    const V = positionViewDirection;
    const lit = dot(normal, L);
    const front = saturate(lit.mul(0.86).add(0.14));
    const towards = pow(saturate(dot(L, V).negate()), float(3));
    const behind = saturate(lit.negate().mul(0.8).add(0.2)).mul(saturate(lit.negate().mul(8).add(0.5)));
    const shining = through.mul(behind.mul(towards.mul(1.1).add(1)));
    // The nap of cotton catches the light at a grazing angle.
    const nap = pow(saturate(dot(normal, V)).oneMinus(), float(3)).mul(front).mul(0.35);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(color.mul(front.add(nap)).add(shining)).mul(1 / Math.PI));
    const glint = pow(saturate(dot(normal, normalize(L.add(V)))), float(40)).mul(brass).mul(front);
    reflectedLight.directSpecular.addAssign(lightColor.mul(color).mul(glint).mul(1.2));
  }

  indirect(builder) {
    const { irradiance, reflectedLight } = builder.context;
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(this.cloth.color).mul(1 / Math.PI));
  }
}

class ClothMaterial extends MeshStandardNodeMaterial {
  constructor(cloth) {
    super();
    this.cloth = cloth;
    this.side = DoubleSide;
  }

  setupLightingModel() {
    return new ClothLighting(this.cloth);
  }

  customProgramCacheKey() {
    return `cloth-${this.id}`;
  }
}

export function clothMaterial() {
  const at = varying(attribute('aCloth', 'vec4'));
  const u = at.x;
  const v = at.y;
  const own = at.z;
  const halfHigh = mix(float(HEIGHT), float(TIP), u.div(LENGTH)).mul(0.5);
  const fromSide = halfHigh.sub(v.abs()).mul(0.95);
  const fromTip = float(LENGTH).sub(u);
  const edge = min(min(u, fromSide), fromTip);
  const along = u.lessThan(fromSide).select(v, u);

  const noise = (su, sv, salt) => mx_noise_float(vec3(u.mul(su), v.mul(sv), own.mul(13).add(salt)));
  const fine = (pitch) => smoothstep(0.75, 0.3, max(fwidth(u), fwidth(v)).div(pitch));
  const weave = fine(THREAD);
  const wu = u.mul((2 * Math.PI) / THREAD);
  const wv = v.mul((2 * Math.PI) / THREAD);
  const knot = sin(wu).mul(sin(wv)).mul(weave);
  const slubs = noise(45, 620, 1).mul(0.5).add(noise(620, 45, 2).mul(0.3));

  const hem = smoothstep(HEM + 0.0008, HEM - 0.0008, edge);
  const stitchAt = edge.sub(HEM - 0.0022).abs();
  const dash = step(0.3, along.div(0.0046).fract()).mul(fine(0.0046));
  const stitch = smoothstep(0.0008, 0.0002, stitchAt).mul(dash);

  // Where it lay folded for years, the colour has gone first.
  const wander = noise(30, 30, 3).mul(0.008).add(noise(90, 90, 15).mul(0.003));
  const fold = (distance) => smoothstep(0.007, 0, distance.add(wander).abs());
  const crease = max(max(fold(u.sub(0.106)), fold(u.sub(0.205))), fold(v.sub(u.mul(0.09)).add(0.008)).mul(0.6)).mul(noise(22, 22, 16).mul(0.45).add(0.6));

  const faded = saturate(noise(16, 16, 4).mul(0.9).add(noise(55, 55, 5).mul(0.5)).add(u.div(LENGTH).mul(0.5)).add(crease.mul(0.55)).sub(0.12));
  let color = mix(vec3(...RED), vec3(...FADED), faded.mul(0.72));
  color = color.mul(knot.mul(0.16).add(1)).mul(slubs.mul(0.22).add(1));
  color = mix(color, vec3(...FADED), hem.mul(0.55).add(crease.mul(0.5)).min(0.75));
  color = color.mul(smoothstep(0.0012, 0.0002, edge.sub(HEM).abs()).mul(0.35).oneMinus());
  const flat = normalize(varying(attribute('normal', 'vec3')));
  // Faced to the eye, because which side of a flag is seen changes as it flaps.
  const facing = dot(normalize(viewOf(flat)), positionViewDirection).greaterThanEqual(0).select(float(1), float(-1));
  // A ridge towards the eye has worn pale and a hollow holds the shade, which the sun alone hardly shows on a flat cloth.
  const fold3 = varying(attribute('aFold', 'float')).mul(facing);
  color = mix(color, vec3(...FADED).mul(1.15), saturate(fold3).mul(0.45)).mul(saturate(fold3.negate()).mul(0.55).oneMinus());
  color = mix(color, color.mul(1.7).add(vec3(0.02, 0.006, 0.004)), stitch.mul(0.7));
  const reached = smoothstep(0.45, 1, u.div(LENGTH)).mul(0.75).add(smoothstep(0.022, 0, halfHigh.add(v)).mul(0.45));
  const dirt = saturate(reached.add(noise(48, 48, 6).mul(0.75)).add(noise(170, 170, 7).mul(0.4)).sub(0.62));
  color = mix(color, vec3(0.055, 0.03, 0.016), dirt.mul(0.85));
  const speck = smoothstep(0.42, 0.62, noise(260, 260, 8)).mul(smoothstep(0.1, 0.6, noise(24, 24, 9)));
  color = mix(color, vec3(0.045, 0.022, 0.012), speck.mul(0.75));

  const eyeV = float(HEIGHT / 2 - EYELET.from);
  const eye = vec2(u.sub(EYELET.in), v.abs().sub(eyeV)).length();
  const brass = smoothstep(0.0068, 0.006, eye);
  const lip = smoothstep(0.0048, 0.0032, eye).mul(0.5).add(smoothstep(0.0052, 0.0068, eye).mul(0.4));
  color = mix(color, vec3(0.062, 0.043, 0.02).mul(lip.oneMinus()).mul(noise(400, 400, 10).mul(0.35).add(1)), brass);

  const thin = hem.mul(0.55).oneMinus().mul(dirt.mul(0.45).oneMinus()).mul(brass.oneMinus()).mul(knot.mul(-0.25).add(1)).mul(slubs.mul(-0.5).add(1));
  const through = color.mul(vec3(3.6, 2.9, 1.8)).mul(thin);

  const slopeU = cos(wu).mul(sin(wv)).mul(weave).mul(0.22).add(noise(70, 38, 11).mul(0.28)).add(smoothstep(0.0045, 0, u.sub(0.106).add(wander).abs()).mul(u.sub(0.106).sign()).mul(0.4));
  const slopeV = sin(wu).mul(cos(wv)).mul(weave).mul(0.22).add(noise(38, 70, 12).mul(0.28)).add(hem.mul(fromSide.lessThan(0.008).select(v.sign().mul(0.25), 0)));

  const tangent = normalize(varying(attribute('aTangent', 'vec3')));
  const bumped = normalize(viewOf(flat.sub(tangent.mul(slopeU)).sub(cross(flat, tangent).mul(slopeV))));
  const normal = bumped.mul(facing);

  const made = new ClothMaterial({ color, through, normal, brass });
  const position = attribute('position', 'vec3');
  made.colorNode = color;
  made.normalNode = normal;
  // Because its own folds in the shadow map come out as rings and black bands; what stands further off still shades it.
  made.receivedShadowPositionNode = positionWorld.add(sunWorld.mul(0.04));
  made.mrtNode = marked(position, attribute('aBefore', 'vec3'), normal, float(0.5));
  const fray = noise(900, 900, 13).mul(0.0007).add(0.0003).add(smoothstep(LENGTH * 0.7, LENGTH, u).mul(noise(60, 700, 14).mul(0.0042).max(0)));
  made.maskNode = edge.greaterThan(fray).and(eye.greaterThan(0.003));
  return made;
}

export function rodMaterial(library, { position, before, normal: world }) {
  const made = new MeshStandardNodeMaterial();
  const part = varying(attribute('aPart', 'float'));
  const local = varying(attribute('position', 'vec3'));
  const tie = part.greaterThan(1.5);
  const knob = part.greaterThan(0.5).and(tie.not());
  const around = local.x.add(local.z);
  const layer = library.layer(RUST, vec2(around.mul(3), local.y), 0.11);
  const deep = layer.color.r.sub(layer.color.b).mul(2.2).clamp(0, 1);
  // Streaks down the rod where water ran. The ball has none: stretched over a sphere they read as the grain of wood.
  const streaks = smoothstep(0.35, 0.75, deep.add(mx_noise_float(local.mul(vec3(900, 55, 900))).mul(0.45)));
  const freckles = smoothstep(0.25, 0.55, mx_noise_float(local.mul(420)).add(mx_noise_float(local.mul(130)).mul(0.6)));
  const rusty = knob.select(freckles.mul(0.8), streaks);
  const bare = knob.select(vec3(0.1, 0.095, 0.088), vec3(0.21, 0.2, 0.185));
  const steel = mix(bare, vec3(0.1, 0.042, 0.015), rusty).mul(mx_noise_float(local.mul(300)).mul(0.25).add(1));
  const dull = vec3(0.085, 0.066, 0.04).mul(mx_noise_float(local.mul(600)).mul(0.5).add(1));
  const normal = normalize(viewOf(world));
  made.positionNode = position;
  made.colorNode = tie.select(dull, steel);
  made.normalNode = normal;
  made.roughnessNode = tie.select(float(0.64), mix(knob.select(float(0.46), float(0.36)), float(0.8), rusty));
  made.metalnessNode = tie.select(float(0.6), mix(float(0.75), float(0.25), rusty));
  made.mrtNode = marked(position, before, normal, float(1));
  return made;
}
