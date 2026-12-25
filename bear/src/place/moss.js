import { Mesh, Vector3 } from 'three/webgpu';
import { attribute, float, max, mix, normalize, positionGeometry, smoothstep, uniform, varying, vec2, vec3 } from 'three/tsl';
import { inView, ribbonAt, ribbonGeometry } from '../fur/strands.js';
import { StrandMaterial } from '../fur/light.js';
import { ownSpeed, sunWorld } from '../picture/frame.js';
import { PERIOD, groundHeight, loopNoise, mossNoise } from './ground-height.js';
import { pawPrints } from './ground.js';
import { hash2, randomFrom } from './noise.js';
import { coverAt } from './ground.js';

const STRIDE = 16;
const HALF_WIDTH = 1.05;

const GREENS = [
  [0.1, 0.13, 0.018], [0.05, 0.095, 0.014], [0.03, 0.062, 0.012], [0.085, 0.11, 0.022], [0.082, 0.062, 0.02],
];
const LITTER = [[0.075, 0.038, 0.016], [0.045, 0.027, 0.015], [0.11, 0.07, 0.032]];

export function growMoss(seed = 7) {
  const random = randomFrom(seed);
  const out = [];
  const push = (root, length, dir, width, color, lie) => {
    out.push(...root, length, ...dir, width, ...color, lie, random(), 0, 0, 0);
  };
  const shoots = 170000;
  for (let i = 0; i < shoots; i++) {
    const x = (random() * 2 - 1) * HALF_WIDTH;
    const z = -random() * PERIOD;
    const c = coverAt(x, z);
    const tuft = hash2(Math.floor(x / 0.025), Math.floor(z / 0.025), 57) < 0.045 && mossNoise(x, z) > -0.85;
    if (!tuft && random() > c.moss ** 1.7 * (1 - c.stones)) continue;
    const size = [0.007, 0.011, 0.017][Math.floor(random() ** 1.6 * 3)] * (tuft ? 1.1 : 0.3 + c.moss * 0.85);
    const hue = loopNoise(x, z, 31, 58) * 1.6 + loopNoise(x, z, 87, 59) + (random() - 0.5) * 0.7;
    const green = GREENS[Math.min(GREENS.length - 1, Math.max(0, Math.floor((hue + 1.1) * 2.3)))];
    const shade = 0.75 + random() * 0.6;
    const y = groundHeight(x, z) - 0.008;
    for (let k = 0; k < 5; k++) {
      const turn = random() * Math.PI * 2;
      const out1 = 0.2 + random() * 0.9;
      const dir = [Math.cos(turn) * out1, 1, Math.sin(turn) * out1];
      const long = Math.hypot(...dir);
      push([x + (random() - 0.5) * 0.006, y, z + (random() - 0.5) * 0.006], size * (0.7 + random() * 0.6), dir.map((v) => v / long), 0.0017 + random() * 0.0014, green.map((v) => v * shade), 0);
    }
  }
  for (let i = 0; i < 13000; i++) {
    const x = (random() * 2 - 1) * HALF_WIDTH;
    const z = -random() * PERIOD;
    const turn = random() * Math.PI * 2;
    const needle = LITTER[Math.floor(random() * LITTER.length)];
    const c = coverAt(x, z);
    const y = groundHeight(x, z) + 0.002 + random() * 0.006 + c.moss * 0.004;
    push([x, y, z], 0.012 + random() * 0.022, [Math.cos(turn), (random() - 0.4) * 0.25, Math.sin(turn)], 0.0006 + random() * 0.0005, needle.map((v) => v * (0.6 + random() * 0.8)), 1);
  }
  const data = new Float32Array(out);
  const count = data.length / STRIDE;
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const shuffled = new Float32Array(data.length);
  order.forEach((from, to) => shuffled.set(data.subarray(from * STRIDE, (from + 1) * STRIDE), to * STRIDE));
  return shuffled;
}

export function createMoss(data) {
  const geometry = ribbonGeometry(data, 3, ['mRoot', 'mDir', 'mColor', 'mMore'], STRIDE);
  const root = attribute('mRoot', 'vec4');
  const dir = attribute('mDir', 'vec4');
  const look = attribute('mColor', 'vec4');
  const more = attribute('mMore', 'vec4');
  const t = positionGeometry.x;

  return [0, -PERIOD].map((offset) => {
    const shift = uniform(new Vector3(0, 0, offset));
    const base = root.xyz.add(shift);
    const lie = look.w;
    let away = vec2(0, 0);
    let pressed = float(0);
    for (const print of pawPrints) {
      const d = base.xz.sub(vec2(print.x, print.y.sub(0.075)));
      const far = d.div(vec2(0.11, 0.14)).length();
      const under = smoothstep(1.3, 0.7, far).mul(print.w);
      pressed = max(pressed, under);
      away = away.add(normalize(d.add(0.0001)).mul(smoothstep(1.7, 1, far).mul(print.w)));
    }
    const length = root.w;
    const up = dir.xyz;
    const droop = vec3(0, -0.22, 0).mul(float(1).sub(lie));
    const flat = vec3(float(1).sub(pressed.mul(0.4)), float(1).sub(pressed.mul(0.85)), float(1).sub(pressed.mul(0.4)));
    const reach = up.mul(t).add(droop.mul(t.mul(t))).mul(length).mul(flat)
      .add(vec3(away.x, 0, away.y).mul(t).mul(length).mul(0.8));
    const position = base.add(reach);
    const tangent = normalize(up.add(droop.mul(t.mul(2))).mul(flat).add(vec3(away.x, 0, away.y).mul(0.6)));
    const shown = ribbonAt(position, tangent, dir.w);
    const color = look.xyz.mul(mix(float(0.3).add(lie.mul(0.6)), float(1.15), t));
    const hair = {
      color: varying(color),
      tip: varying(look.xyz.mul(1.3)),
      along: varying(t),
      tangent: varying(inView(tangent)),
      normal: varying(inView(vec3(0, 1, 0))),
      shift: varying(more.x.sub(0.5).mul(0.3)),
      depth: varying(float(0.3).sub(lie.mul(0.22))),
      open: varying(float(1).sub(pressed.mul(0.6))),
      gloss: 0.08,
    };
    const material = new StrandMaterial(hair);
    material.positionNode = shown;
    material.normalNode = inView(vec3(0, 1, 0));
    material.colorNode = hair.color;
    material.mrtNode = ownSpeed(shown, shown);
    material.receivedShadowPositionNode = varying(shown.add(sunWorld.mul(0.004)));
    const mesh = new Mesh(geometry, material);
    Object.assign(mesh, { frustumCulled: false, receiveShadow: true });
    return mesh;
  });
}
