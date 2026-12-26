import { HemisphereLight, HemisphereLightNode, Vector3 } from 'three/webgpu';
import { cameraViewMatrix, float, max, mix, mx_noise_float, normalWorld, pmremTexture, positionWorld, saturate, smoothstep, uniform, vec2, vec3 } from 'three/tsl';

export const MOUTH_DISC = { at: [0.1, 1.05, -5.3], radius: 1.75 };

export const insideTune = { floor: uniform(0.02), sky: uniform(0.9), warm: uniform(2), lamp: uniform(12), sun: uniform(5) };

// The same numbers on both sides: the muzzle is lit outside the shaders' scene and needs them in plain code.
function parts(px, py, pz, math) {
  const { smooth, sqrt, mix_ } = math;
  const narrow = smooth(-5.6, -2.8, pz);
  const qx = math.div(px, mix_(2.15, 2.75, narrow));
  const qy = math.div(math.sub(py, 0.4), mix_(1.95, 2.3, narrow));
  const radial = math.sub(1, smooth(1.08, 1.4, sqrt(math.add(math.mul(qx, qx), math.mul(qy, qy)))));
  const front = smooth(-6.1, -3.9, pz);
  const back = math.sub(1, smooth(2.9, 3.6, pz));
  return math.mul(math.mul(radial, front), back);
}

const inShader = {
  smooth: (a, b, x) => smoothstep(a, b, x),
  sqrt: (x) => x.sqrt(),
  mix_: (a, b, t) => mix(float(a), float(b), t),
  div: (a, b) => a.div(b),
  sub: (a, b) => (typeof a === 'number' ? float(a).sub(b) : a.sub(b)),
  add: (a, b) => a.add(b),
  mul: (a, b) => a.mul(b),
};

const inCode = {
  smooth: (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  sqrt: Math.sqrt,
  mix_: (a, b, t) => a + (b - a) * t,
  div: (a, b) => a / b,
  sub: (a, b) => a - b,
  add: (a, b) => a + b,
  mul: (a, b) => a * b,
};

function mouthShare(position, normal) {
  const to = vec3(...MOUTH_DISC.at).sub(position);
  const far = to.length().max(0.001);
  const facing = saturate(normal.dot(to.div(far)).mul(0.6).add(0.45));
  const r2 = MOUTH_DISC.radius ** 2;
  return float(r2).div(far.mul(far).add(r2)).mul(facing);
}

// How much of the sky and of the warm light from the mouth reaches a point: all of the sky and none of the warmth outside.
export function insideLight(position, normal) {
  const inside = parts(position.x, position.y, position.z, inShader);
  const mouth = mouthShare(position, normal);
  const sky = mix(float(1), max(insideTune.floor, mouth.mul(insideTune.sky).add(insideTune.floor.mul(0.6))).min(1), inside);
  const to = vec3(...MOUTH_DISC.at).sub(position);
  const r2 = MOUTH_DISC.radius ** 2;
  const lamp = float(r2).div(to.dot(to).add(r2)).mul(inside);
  return { sky, warm: mouth.mul(inside), inside, lamp, to: to.normalize() };
}

export function insideShare([x, y, z], [nx, ny, nz] = [0, 1, 0]) {
  const inside = parts(x, y, z, inCode);
  const to = MOUTH_DISC.at.map((v, i) => v - [x, y, z][i]);
  const far = Math.max(0.001, Math.hypot(...to));
  const facing = Math.min(1, Math.max(0, ((nx * to[0] + ny * to[1] + nz * to[2]) / far) * 0.6 + 0.45));
  const mouth = ((MOUTH_DISC.radius ** 2) / (far * far + MOUTH_DISC.radius ** 2)) * facing;
  const low = insideTune.floor.value;
  const lit = Math.min(1, Math.max(low, mouth * insideTune.sky.value + low * 0.6));
  return { sky: 1 + (lit - 1) * inside, warm: mouth * inside, inside };
}

// One node for every material, because each copy would be written out and compiled again.
let here = null;
const insideHere = () => (here ??= insideLight(positionWorld, normalWorld));

// The colour of the sky picture's light, which the evening moves away from the morning's.
export const skyTint = uniform(new Vector3(1, 1, 1));
export const insideEnvironment = (environment) => pmremTexture(environment).mul(insideHere().sky).mul(skyTint);

// Sunlit ground outside throws warm light in through the mouth.
export const mouthColor = uniform(new Vector3(1, 0.9, 0.77));
const WARM = vec3(mouthColor);

// A patch of sun painted on the bed, because two trunks of the wood stand in the real sun's way to it.
export const BED_SUN = { at: [0.1, -0.66], half: [0.52, 0.56], from: [-0.55, 0.75, 0.05] };
const bedSunDirection = vec3(...BED_SUN.from).normalize();

function bedSun() {
  const d = positionWorld.xz.sub(vec2(...BED_SUN.at)).div(vec2(...BED_SUN.half));
  const leaves = mx_noise_float(positionWorld.mul(9)).mul(0.6).add(mx_noise_float(positionWorld.mul(23)).mul(0.3)).add(0.8).clamp(0, 1.2);
  return d.dot(d).pow(2).negate().exp().mul(leaves).mul(insideTune.sun);
}

class InsideHemisphereNode extends HemisphereLightNode {
  setup(builder) {
    const { colorNode, groundColorNode } = this;
    const light = insideHere();
    this.colorNode = colorNode.mul(light.sky);
    this.groundColorNode = groundColorNode.mul(light.sky);
    super.setup(builder);
    Object.assign(this, { colorNode, groundColorNode });
    builder.context.irradiance.addAssign(WARM.mul(light.warm).mul(insideTune.warm));
    // A lamp as well as a glow, because only a direction puts a rim on the fur and shines through its tips.
    const { lightingModel, reflectedLight } = builder.context;
    // One light for both, turned towards the patch where the patch is, because each light more is compiled into every material.
    const lamp = WARM.mul(light.lamp).mul(insideTune.lamp);
    const onBed = bedSun().toVar();
    const sun = vec3(1, 0.84, 0.62).mul(onBed);
    const share = onBed.div(insideTune.sun.max(0.001)).clamp(0, 1);
    lightingModel.direct({
      lightDirection: cameraViewMatrix.transformDirection(mix(light.to, bedSunDirection, share).normalize()),
      lightColor: lamp.add(sun),
      reflectedLight,
    }, builder);
  }
}

export class InsideHemisphere extends HemisphereLight {}
InsideHemisphere.registerNode(InsideHemisphereNode);
