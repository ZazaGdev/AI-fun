import { Mesh, Sphere, Vector3 } from 'three/webgpu';
import { attribute, float, max, mix, normalize, positionGeometry, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import { inView, ribbonAt, ribbonGeometry } from '../fur/strands.js';
import { StrandMaterial } from '../fur/light.js';
import { ownSpeed, sunWorld } from '../picture/frame.js';
import { groundHeight, riverAt } from './ground-height.js';
import { coverAt, pawPrints } from './ground.js';
import { hash2, noise2, randomFrom } from './noise.js';
import { LENGTH, placeBeside } from './path.js';

const STRIDE = 16;
const HALF_WIDTH = 1.9;
export const PIECE = 2.4;

const GREENS = [
  [0.11, 0.14, 0.018], [0.05, 0.095, 0.014], [0.025, 0.055, 0.014], [0.085, 0.115, 0.022], [0.085, 0.06, 0.018],
];
const LITTER = [[0.085, 0.038, 0.014], [0.045, 0.025, 0.013], [0.13, 0.08, 0.034]];

function shuffled(out, random) {
  const data = new Float32Array(out);
  const count = data.length / STRIDE;
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const made = new Float32Array(data.length);
  order.forEach((from, to) => made.set(data.subarray(from * STRIDE, (from + 1) * STRIDE), to * STRIDE));
  return made;
}

export function growMoss(seed = 7) {
  const random = randomFrom(seed);
  const pieces = [];
  for (let from = 0; from < LENGTH + 1; from += PIECE) {
    const out = [];
    const push = (root, length, dir, width, color, lie) => {
      out.push(...root, length, ...dir, width, ...color, lie, random(), 0, 0, 0);
    };
    const somewhere = () => {
      const side = (random() * 2 - 1) * HALF_WIDTH;
      return placeBeside(from + random() * PIECE, side);
    };
    for (let i = 0; i < 30000; i++) {
      const { x, z } = somewhere();
      const c = coverAt(x, z);
      const tuft = hash2(Math.floor(x / 0.03), Math.floor(z / 0.03), 57) < 0.035 && noise2(x * 2, z * 2, 58) > 0.1 && c.trail < 0.5;
      if (riverAt(x, z) > 0.2 || (!tuft && random() > c.moss ** 1.6 * (1 - c.stones))) continue;
      const size = [0.008, 0.012, 0.019][Math.floor(random() ** 1.6 * 3)] * (tuft ? 2.2 : 0.3 + c.moss * 0.95);
      const hue = noise2(x * 4, z * 4, 58) * 1.7 + noise2(x * 13, z * 13, 59) + (random() - 0.5) * 0.7;
      const green = GREENS[Math.min(GREENS.length - 1, Math.max(0, Math.floor((hue + 1.1) * 2.3)))];
      const shade = 0.75 + random() * 0.6;
      const y = groundHeight(x, z) - 0.008;
      for (let k = 0; k < 6; k++) {
        const turn = random() * Math.PI * 2;
        const lean = 0.2 + random() * 0.9;
        const dir = [Math.cos(turn) * lean, 1, Math.sin(turn) * lean];
        const long = Math.hypot(...dir);
        push([x + (random() - 0.5) * 0.012, y, z + (random() - 0.5) * 0.012], size * (0.7 + random() * 0.6), dir.map((v) => v / long), 0.0016 + random() * 0.0014, green.map((v) => v * shade), 0);
      }
    }
    for (let i = 0; i < 9000; i++) {
      const { x, z } = somewhere();
      if (riverAt(x, z) > 0.2) continue;
      const turn = random() * Math.PI * 2;
      const needle = LITTER[Math.floor(random() * LITTER.length)];
      const c = coverAt(x, z);
      const y = groundHeight(x, z) + 0.002 + random() * 0.006 + c.moss * 0.004;
      push([x, y, z], 0.014 + random() * 0.028, [Math.cos(turn), (random() - 0.4) * 0.25, Math.sin(turn)], 0.0006 + random() * 0.0007, needle.map((v) => v * (0.6 + random() * 0.8)), 1);
    }
    pieces.push({ from, data: shuffled(out, random) });
  }
  return pieces;
}

export function createMoss(pieces) {
  return pieces.map(({ from, data }) => {
    const geometry = ribbonGeometry(data, 2, ['mRoot', 'mDir', 'mColor', 'mMore'], STRIDE);
    const middle = placeBeside(from + PIECE / 2, 0);
    geometry.boundingSphere = new Sphere(new Vector3(middle.x, 0, middle.z), PIECE + HALF_WIDTH);
    const root = attribute('mRoot', 'vec4');
    const dir = attribute('mDir', 'vec4');
    const look = attribute('mColor', 'vec4');
    const more = attribute('mMore', 'vec4');
    const t = positionGeometry.x;
    const base = root.xyz;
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
      open: varying(float(0.75).sub(pressed.mul(0.45))),
      gloss: 0.08,
    };
    const material = new StrandMaterial(hair);
    material.positionNode = shown;
    material.normalNode = inView(vec3(0, 1, 0));
    material.colorNode = hair.color;
    material.mrtNode = ownSpeed(shown, shown);
    material.receivedShadowPositionNode = varying(shown.add(sunWorld.mul(0.004)));
    const mesh = new Mesh(geometry, material);
    Object.assign(mesh, { receiveShadow: true });
    mesh.userData.from = from;
    return mesh;
  });
}
