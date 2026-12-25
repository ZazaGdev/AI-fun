import { BufferAttribute, BufferGeometry, Mesh } from 'three/webgpu';
import { abs, attribute, exp, float, fract, mix, normalize, positionGeometry, positionWorld, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import { inView } from '../fur/strands.js';
import { ownSpeed } from '../picture/frame.js';
import { riverMiddle } from './ground-height.js';
import { clamp, mix as blend, smooth } from './noise.js';
import { END_U } from './path.js';
import { APEX_U, POOL, lipNear } from './river-shape.js';
import { WaterMaterial, mirrored, waterTime } from './water-kit.js';

const STRIKE = 0.66;

function rows() {
  const out = [];
  for (let u = APEX_U - 0.2, step = 0.075; u < END_U + 130; u += step) {
    out.push(u);
    if (u > APEX_U + 6) step = Math.min(1.6, step * 1.022);
  }
  return out;
}

function acrossAt() {
  const out = [];
  for (let x = 0, step = 0.075; x < 13; x += step, step *= x > 4 ? 1.035 : 1) out.push(x);
  return [...out.slice(1).map((x) => -x).reverse(), ...out];
}

export function poolGeometry() {
  const us = rows();
  const xs = acrossAt();
  const positions = new Float32Array(us.length * xs.length * 3);
  const pool = new Float32Array(us.length * xs.length * 4);
  const far = (x, u) => (u < APEX_U + 14 ? lipNear(x, u).d - STRIKE : u - APEX_U);
  us.forEach((u, j) => {
    const mid = riverMiddle(u);
    xs.forEach((across, i) => {
      const n = j * xs.length + i;
      const x = mid + across;
      positions.set([x, POOL, -u], n * 3);
      const near = u < APEX_U + 14 ? lipNear(x, u) : { a: 0, d: u - APEX_U };
      // Because past the ends of the lip its distance means nothing.
      const d = (u < APEX_U + 14 ? near.d - STRIKE : u - APEX_U) + smooth(APEX_U + 4.8, APEX_U + 7.4, u) * 5;
      const away = [far(x + 0.3, u) - far(x - 0.3, u), far(x, u + 0.3) - far(x, u - 0.3)];
      const long = Math.hypot(...away) || 1;
      const share = 1 - smooth(0.6, 4.5, d);
      const dx = (away[0] / long) * share;
      const du = blend(1, away[1] / long, share);
      const size = Math.hypot(dx, du) || 1;
      pool.set([clamp(d, -1, 60), dx / size, -du / size, near.a], n * 4);
    });
  });
  const index = new Uint32Array((us.length - 1) * (xs.length - 1) * 6);
  let k = 0;
  for (let j = 0; j < us.length - 1; j++) {
    for (let i = 0; i < xs.length - 1; i++) {
      const a = j * xs.length + i;
      index.set([a, a + 1, a + xs.length, a + 1, a + xs.length + 1, a + xs.length], k);
      k += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('pool', new BufferAttribute(pool, 4));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(positions.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}

export function createPool(geometry, noise) {
  const attr = attribute('pool', 'vec4');
  const P = varying(attr);
  const [d, a] = [P.x, P.w];
  const dir = vec2(P.y, P.z);
  const T = waterTime;

  const heave = (at, far) => {
    const boil = exp(far.max(0).div(-0.75));
    const lumps = noise(at.div(1.7).add(vec2(T.mul(0.31), T.mul(0.23)))).level(2).r
      .add(noise(at.div(1.05).sub(vec2(T.mul(0.43), T.mul(-0.29)))).level(2).g).sub(1);
    const stands = far.mul(8.5).add(noise(at.div(2.1)).level(2).g.mul(7)).sin().mul(exp(far.max(0).div(-2.3))).mul(0.022);
    return lumps.mul(boil.mul(0.1).add(0.022)).add(stands).add(boil.mul(0.045));
  };
  const position = positionGeometry.add(vec3(0, heave(positionGeometry.xz, attr.x), 0));

  const at = positionWorld.xz;
  const strike = exp(d.max(0).div(-0.8));
  const speed = exp(d.max(0).div(-1.7)).mul(1.1).add(0.28);
  // Two copies half a turn apart, so that neither is seen when the flow has drawn it too far.
  const phases = [fract(T.mul(0.55)), fract(T.mul(0.55).add(0.5))];
  const weight = abs(phases[0].mul(2).sub(1));
  const carried = phases.map((ph, i) => at.sub(dir.mul(speed).mul(ph.sub(0.5)).mul(1.8)).add(float(i * 0.73)));
  const both = (f) => mix(f(carried[0]), f(carried[1]), weight);
  const clumps = both((p) => noise(p.div(2.6)).r.mul(0.55).add(noise(p.div(0.85)).g.mul(0.45)));
  const net = both((p) => noise(p.div(1.9).add(noise(p.div(0.9)).rg.mul(0.2))).b);
  const bubbles = both((p) => noise(p.div(0.7)).a);
  const drawn = noise(vec2(a.div(1.35).add(noise(at.div(1.7)).r.mul(0.5)), d.sub(T.mul(0.55)).div(4.2))).g;
  const amount = strike.mul(0.9).add(exp(d.max(0).div(-4.5)).mul(0.5));
  const body = smoothstep(float(0.76).sub(amount.mul(0.5)), float(0.98).sub(amount.mul(0.42)), clumps.add(bubbles.sub(0.5).mul(0.3)));
  const torn = mix(smoothstep(0.25, 0.85, net.add(bubbles.sub(0.5).mul(0.7))), float(1), strike.mul(strike));
  const strings = smoothstep(0.66, 0.8, drawn.add(bubbles.sub(0.5).mul(0.16))).mul(exp(d.max(0).div(-5.5))).mul(net.mul(0.7).add(0.45));
  const rapids = smoothstep(9, 14, d).mul(smoothstep(0.66, 0.84, noise(vec2(at.x.div(2.4), at.y.div(1.1).add(noise(at.div(3)).g))).r)).mul(bubbles.add(0.3));
  const white = body.mul(torn).add(strings).add(rapids).add(strike.mul(strike).mul(clumps).mul(0.8)).clamp(0, 1).mul(mix(float(0.55), float(1), smoothstep(0.1, 0.7, net.add(clumps.mul(0.5)))));

  const E = 0.05;
  const small = (p) => noise(p.div(1.2)).r.mul(0.02).add(noise(p.div(0.55)).g.mul(0.006));
  const height = (shift) => both((p) => small(p.add(shift))).add(heave(at.add(shift), d.add(shift.x.mul(dir.x)).add(shift.y.mul(dir.y)))).add(body.mul(0.004));
  const h0 = height(vec2(0, 0));
  const normal = normalize(vec3(h0.sub(height(vec2(E, 0))).div(E), 1, h0.sub(height(vec2(0, E))).div(E)));

  const mirror = mirrored(normal, noise);
  const deep = vec3(0.004, 0.017, 0.01).add(vec3(0.014, 0.05, 0.036).mul(strike.mul(clumps).mul(1.6)));
  const material = new WaterMaterial({
    albedo: vec3(0.55, 0.62, 0.62).mul(white).mul(mix(float(0.5), float(1.1), bubbles.mul(0.6).add(clumps.mul(0.4)))),
    normal: inView(normal),
    thin: white.mul(strike).mul(0.25),
    gloss: mix(float(4), float(0.15), white),
  }, 'pool');
  material.positionNode = position;
  material.normalNode = inView(normal);
  material.emissiveNode = mix(deep, mirror.color, mirror.fresnel).mul(float(1).sub(white));
  material.mrtNode = ownSpeed(positionWorld, positionWorld);

  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { receiveShadow: true, frustumCulled: false });
  return mesh;
}
