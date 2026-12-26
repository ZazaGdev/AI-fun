import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cross, dot, float, fract, max, normalize, positionGeometry, positionView, pow, saturate, screenUV, smoothstep, uniform, varying, vec2, vec3 } from 'three/tsl';
import { duskTint, ownSpeed, pixelAtOne, sunWorld } from '../picture/frame.js';
import { randomFrom } from './noise.js';
import { A_FROM, A_TO, GRAVITY, LIP_DROP, POOL, WATER, fluxAt, lipAt, strikeAt, throwAt } from './river-shape.js';
import { viewZAt, wading, waterTime } from './water-kit.js';

export const COUNTS = { curtain: 17000, splash: 24000, paws: 500, mist: 640 };

const TOP = WATER - LIP_DROP;
const WHOLE = Math.sqrt((2 * (TOP - POOL)) / GRAVITY);

export function sprayData(seed = 71) {
  const random = randomFrom(seed);
  const total = Object.values(COUNTS).reduce((a, b) => a + b, 0);
  const from = new Float32Array(total * 4);
  const speed = new Float32Array(total * 4);
  const look = new Float32Array(total * 4);
  let k = 0;
  const add = (kind, at, v, life, phase, size, bright) => {
    from.set([...at, kind], k * 4);
    speed.set([...v, life], k * 4);
    look.set([phase, size, bright, random()], k * 4);
    k++;
  };
  // More where more water falls, so that the rocks in the lip keep their gaps.
  const where = () => {
    for (;;) {
      const a = A_FROM + (A_TO - A_FROM) * random();
      if (random() < fluxAt(a) ** 1.5) return a;
    }
  };
  const around = () => random() - random();
  for (let i = 0; i < COUNTS.curtain; i++) {
    const a = where();
    const lip = lipAt(a);
    const v = throwAt(a) * (0.9 + random() * 0.45);
    const out = random() * 0.04;
    add(0, [lip.x + lip.nx * out, TOP + around() * 0.02, -(lip.u + lip.nu * out)], [lip.nx * v + around() * 0.22, around() * 0.3, -lip.nu * v + around() * 0.22], WHOLE, random(), 0.003 + random() ** 3 * 0.009, 0.7 + random() * 0.5);
  }
  for (let i = 0; i < COUNTS.splash; i++) {
    const a = where();
    const foot = strikeAt(a);
    const up = 0.35 + random() ** 2.6 * 3.1;
    const out = around() * 0.9 + 0.25;
    const back = random() * 0.22;
    add(1, [foot.x - foot.nx * back + around() * 0.1, POOL + random() * 0.08, -(foot.u - foot.nu * back + around() * 0.1)], [foot.nx * out + around() * 0.55, up, -foot.nu * out + around() * 0.55], (2 * up) / GRAVITY, random(), 0.004 + random() ** 4 * 0.018, 0.65 + random() * 0.55);
  }
  // Thrown up where a paw goes in. The place is the paw's, so only the way they fly is held here.
  for (let i = 0; i < COUNTS.paws; i++) {
    const turn = random() * Math.PI * 2;
    const wide = 0.15 + random() * 0.55;
    const up = 0.35 + random() ** 2 * 1.2;
    add(2, [Math.cos(turn) * 0.07, i % 2, Math.sin(turn) * 0.09 - 0.05], [Math.cos(turn) * wide, up, Math.sin(turn) * wide - 0.12], (2 * up) / GRAVITY, random() * 0.07, 0.0016 + random() ** 3 * 0.004, 0.8 + random() * 0.4);
  }
  for (let i = 0; i < COUNTS.mist; i++) {
    const a = where();
    const foot = strikeAt(a);
    const out = 0.1 + random() * 0.45;
    // Mostly small and low, because otherwise the foam meets the curtain in one hard edge.
    const low = i % 3 > 0;
    add(3, [foot.x + around() * 0.3, POOL + (low ? random() * 0.14 : 0.1 + random() * 0.35), -(foot.u + around() * 0.3)], [foot.nx * out * 0.5 + 0.04, 0.05 + random() ** 2 * (low ? 0.12 : 0.34), -foot.nu * out * 0.5 - 0.12], low ? 1.2 + random() * 1.5 : 3.5 + random() * 4, random(), low ? 0.28 + random() * 0.3 : 0.35 + random() * 0.55, low ? 1.8 + random() * 0.8 : 0.6 + random() * 0.6);
  }
  return { from, speed, look, total };
}

export function createSpray(noise, sunColor) {
  const { from, speed, look, total } = sprayData();
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  geometry.setAttribute('sFrom', new InstancedBufferAttribute(from, 4));
  geometry.setAttribute('sSpeed', new InstancedBufferAttribute(speed, 4));
  geometry.setAttribute('sLook', new InstancedBufferAttribute(look, 4));
  geometry.instanceCount = total;

  const A = attribute('sFrom', 'vec4');
  const V = attribute('sSpeed', 'vec4');
  const L = attribute('sLook', 'vec4');
  const kind = A.w;
  const isMist = kind.greaterThan(2.5);
  const isPaw = kind.greaterThan(1.5).and(isMist.not());
  const life = V.w;
  const second = A.y.greaterThan(0.5);
  const paw = isPaw.select(second.select(wading[1], wading[0]), wading[0]);
  const age = isPaw.select(paw.w.sub(L.x), fract(waterTime.div(life).add(L.x)).mul(life));
  const alive = isPaw.select(smoothstep(0, 0.01, age).mul(smoothstep(life, life.mul(0.8), age)).mul(paw.z), float(1));
  const origin = isPaw.select(vec3(paw.x.add(A.x), WATER, paw.y.add(A.z)), A.xyz);
  const pull = isMist.select(float(0), float(GRAVITY));
  const at = (t) => origin.add(V.xyz.mul(t)).sub(vec3(0, pull.mul(t).mul(t).mul(0.5), 0));
  const centre = at(age.max(0));
  const velocity = V.xyz.sub(vec3(0, pull.mul(age.max(0)), 0));
  const whole = age.div(life).clamp(0, 1);

  const eye = cameraPosition.sub(centre);
  const far = eye.length();
  const size = isMist.select(L.y.mul(whole.mul(1.7).add(0.5)), L.y);
  const wide = max(size, far.mul(pixelAtOne).mul(0.9));
  // A drop widened to a pixel is that much fainter.
  const faint = size.div(wide);
  const along = isMist.select(vec3(0, 1, 0), normalize(velocity));
  const side = normalize(cross(along, eye));
  const up = isMist.select(normalize(cross(eye, side)), along);
  const long = isMist.select(wide, max(wide, velocity.length().mul(0.02)));
  const position = centre.add(side.mul(positionGeometry.x).mul(wide)).add(up.mul(positionGeometry.y).mul(long));

  const corner = varying(positionGeometry.xy);
  const vKind = varying(kind);
  const vWhole = varying(whole);
  const vSeed = varying(L.w);
  const vAlpha = varying(isMist.select(
    whole.mul(Math.PI).sin().mul(0.26).mul(L.z).mul(smoothstep(0.35, 1.5, far)),
    alive.mul(faint.sqrt()).mul(L.z).mul(wide.div(long).pow(0.3)),
  ));
  const toEye = varying(normalize(eye.negate()));
  const mist = vKind.greaterThan(2.5);
  const forward = pow(saturate(dot(toEye, sunWorld)), float(5));

  const soft = noise(corner.mul(0.6).add(vec2(vSeed.mul(7), vWhole.mul(0.25).sub(vSeed.mul(3))))).r;
  const puff = smoothstep(0.5, 0.05, corner.length()).mul(smoothstep(0.25, 0.8, soft));
  const bead = smoothstep(0.5, 0.2, corner.x.abs()).mul(smoothstep(0.5, 0.15, corner.y.abs()));
  const clear = smoothstep(0, 0.14, positionView.z.sub(viewZAt(screenUV)));
  const alpha = mist.select(puff.mul(clear), bead).mul(vAlpha);

  const sun = uniform(sunColor.clone());
  const light = sun.mul(forward.mul(mist.select(float(0.9), float(2.4))).add(0.11)).add(vec3(0.16, 0.22, 0.28));

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: 2 });
  material.positionNode = position;
  material.colorNode = light.mul(duskTint);
  material.opacityNode = alpha;
  material.alphaTest = 0.004;
  material.mrtNode = ownSpeed(position, position.sub(velocity.mul(1 / 60)));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { frustumCulled: false, renderOrder: 2 });
  return mesh;
}
