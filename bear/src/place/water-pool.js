import { BufferAttribute, BufferGeometry, Mesh } from 'three/webgpu';
import { abs, attribute, cos, exp, float, fract, sin, mix, normalize, positionGeometry, positionWorld, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import { inView } from '../fur/strands.js';
import { duskTint, ownSpeed } from '../picture/frame.js';
import { riverCourse } from './ground-height.js';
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
    const mid = riverCourse(u);
    xs.forEach((across, i) => {
      const n = j * xs.length + i;
      const x = mid + across;
      positions.set([x, POOL, -u], n * 3);
      // Because past the ends of the lip its distance means nothing.
      const lipped = lipNear(x, Math.min(u, APEX_U + 14)).d - STRIKE;
      const d = blend(lipped, Math.max(lipped, u - APEX_U - 4), smooth(APEX_U + 8.6, APEX_U + 11.5, u));
      const away = [far(x + 0.3, u) - far(x - 0.3, u), far(x, u + 0.3) - far(x, u - 0.3)];
      const long = Math.hypot(...away) || 1;
      const share = 1 - smooth(0.6, 4.5, d);
      const dx = (away[0] / long) * share;
      const du = blend(1, away[1] / long, share);
      const size = Math.hypot(dx, du) || 1;
      pool.set([clamp(d, -1, 60), dx / size, -du / size, 0], n * 4);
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

// Set by hand, because eddies from noise wind the whole pool into one great swirl. Each is across, ahead of the apex, turn, width.
const EDDIES = [[-2.6, 2.1, 1.5, 0.9], [2.3, 2.9, -1.4, 0.8], [-0.9, 4.4, -1.7, 1], [1.6, 5.7, 1.6, 0.9], [-2.6, 7.2, 1.3, 0.9], [0.2, 8.2, -1.4, 1], [0.8, 1.9, 1.1, 0.55], [-0.8, 2.6, -1.2, 0.6]];

function swirled(p) {
  return EDDIES.reduce((q, [x, ahead, turn, wide]) => {
    const centre = vec2(x, -(APEX_U + ahead));
    const off = q.sub(centre);
    const angle = exp(off.dot(off).div(-wide * wide)).mul(turn);
    const [c, s] = [cos(angle), sin(angle)];
    return centre.add(vec2(off.x.mul(c).sub(off.y.mul(s)), off.x.mul(s).add(off.y.mul(c))));
  }, p);
}

export function createPool(geometry, noise) {
  const attr = attribute('pool', 'vec4');
  const P = varying(attr);
  const d = P.x;
  const dir = vec2(P.y, P.z);
  const T = waterTime;

  const heave = (at, far) => {
    const boil = exp(far.max(0).div(-0.7)).mul(smoothstep(-0.5, 0.1, far).mul(0.6).add(0.4));
    const lumps = noise(at.div(1.7).add(vec2(T.mul(0.31), T.mul(0.23)))).level(2).r
      .add(noise(at.div(1.05).sub(vec2(T.mul(0.43), T.mul(-0.29)))).level(2).g).sub(1);
    const rough = noise(at.div(0.42).add(vec2(T.mul(-0.9), T.mul(1.1)))).level(2).r.sub(0.5);
    const stands = far.mul(8.5).add(noise(at.div(2.1)).level(2).g.mul(7)).sin().mul(exp(far.max(0).div(-2.3))).mul(0.014);
    const spatter = noise(at.div(0.17).add(vec2(T.mul(1.9), T.mul(-2.3)))).level(1).a.sub(0.5);
    return lumps.mul(boil.mul(0.035).add(0.016)).add(rough.mul(boil.mul(0.075))).add(spatter.mul(boil.mul(0.028))).add(stands).sub(boil.mul(0.02));
  };
  const position = positionGeometry.add(vec3(0, heave(positionGeometry.xz, attr.x), 0));

  const at = positionWorld.xz;
  const strike = exp(d.max(0).div(-0.75));
  const speed = exp(d.max(0).div(-1.7)).mul(0.8).add(0.22);
  // Two copies half a turn apart, so that neither is seen when the flow has drawn it too far.
  const phases = [fract(T.mul(0.55)), fract(T.mul(0.55).add(0.5))];
  const weight = abs(phases[0].mul(2).sub(1));
  const eddied = swirled(at);
  const drawn = (p) => phases.map((ph, i) => p.sub(dir.mul(speed).mul(ph.sub(0.5)).mul(1.8)).add(float(i * 0.73)));
  const [carried, straight] = [drawn(eddied), drawn(at)];
  const both = (f) => mix(f(carried[0]), f(carried[1]), weight);
  // Not swirled, because swirled ripples read as grooves cut round each eddy.
  const unswirled = (f) => mix(f(straight[0]), f(straight[1]), weight);
  const clumps = both((p) => noise(p.div(2.6)).r.mul(0.55).add(noise(p.div(0.85)).g.mul(0.45)));
  const bubbles = both((p) => noise(p.div(0.62)).a);
  const lacy = both((p) => noise(p.div(0.95).add(noise(p.div(0.7)).rg.mul(0.3))).b);
  // Crests of warped noise, because they branch and end as trails of foam do.
  const ridge = (p, size) => {
    const warped = p.add(vec2(noise(p.div(4.1)).level(2).r, noise(p.div(4.1).add(0.37)).level(2).g).sub(0.5).mul(1.3));
    return float(1).sub(abs(noise(warped.div(size)).level(1).g.sub(0.5)).mul(2));
  };
  const wide = both((p) => ridge(p, vec2(5.2, 6.8)));
  const thin = both((p) => ridge(p.add(2.3), vec2(2.9, 3.6)));
  const share = float(1).sub(smoothstep(0.2, 6, d));
  const grit = lacy.sub(0.5).mul(0.24).add(bubbles.sub(0.5).mul(0.22));
  const trail = smoothstep(mix(float(0.89), float(0.7), share), float(0.99), wide.add(grit))
    .add(smoothstep(mix(float(0.93), float(0.77), share), float(1.02), thin.add(grit.mul(1.4))).mul(0.75)).min(1);
  // Broad bare reaches between the trails, so that the green of the deep shows.
  const patch = both((p) => noise(p.div(7.3)).level(1).r);
  const torn = smoothstep(0.28, 0.55, patch.add(clumps.sub(0.5).mul(0.5)).add(share.mul(0.24)));
  const flecks = smoothstep(mix(float(1.05), float(0.72), share), float(1.12), lacy.add(bubbles.sub(0.5).mul(0.6))).mul(torn);
  const boil = smoothstep(float(0.8).sub(strike.mul(0.75)), float(1.08).sub(strike.mul(0.6)), clumps.add(bubbles.sub(0.5).mul(0.55)).add(lacy.sub(0.5).mul(0.25)));
  const drift = trail.mul(torn).mul(lacy.mul(1.3).add(bubbles.mul(0.7)).add(0.2)).add(flecks.mul(0.7)).mul(mix(float(0.45), float(1), share));
  const rapids = smoothstep(7.5, 11, d).mul(smoothstep(0.62, 0.84, noise(vec2(at.x.div(1.7), at.y.div(1.3).add(noise(at.div(3)).g))).r)).mul(bubbles.add(0.3)).mul(lacy.add(0.4));
  const white = boil.mul(strike.mul(0.85).add(0.15)).mul(smoothstep(0, 0.12, strike)).add(drift).add(rapids).clamp(0, 1);

  const E = 0.05;
  const small = (p) => noise(p.div(1.6)).r.mul(0.013).add(noise(p.div(0.6)).g.mul(0.0035));
  const height = (shift) => unswirled((p) => small(p.add(shift))).add(heave(at.add(shift), d.add(shift.x.mul(dir.x)).add(shift.y.mul(dir.y)))).add(white.mul(0.003));
  const h0 = height(vec2(0, 0));
  const normal = normalize(vec3(h0.sub(height(vec2(E, 0))).div(E), 1, h0.sub(height(vec2(0, E))).div(E)));

  const mirror = mirrored(normal, noise);
  // Glows from within, because air carried under scatters the light far wider than the foam on top shows.
  const air = exp(d.max(0).div(-0.7)).mul(clumps.mul(1.2).add(0.25)).clamp(0, 1);
  const deep = mix(vec3(0.003, 0.019, 0.012), vec3(0.055, 0.15, 0.11), air.mul(air.mul(0.5).add(0.5)));
  const fresnel = mirror.fresnel.mul(1.5).add(0.05).clamp(0, 1);
  const material = new WaterMaterial({
    albedo: mix(vec3(0.42, 0.56, 0.52), vec3(0.66, 0.7, 0.7), strike).mul(white).mul(mix(float(0.55), float(1.1), bubbles.mul(0.6).add(clumps.mul(0.4)))),
    normal: inView(normal),
    thin: white.mul(strike).mul(0.25),
    gloss: mix(float(3), float(0.15), white),
  }, 'pool');
  material.positionNode = position;
  material.normalNode = inView(normal);
  material.emissiveNode = mix(deep, mirror.color.mul(1.5), fresnel).mul(float(1).sub(white.mul(0.9))).mul(duskTint);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);

  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { receiveShadow: true, frustumCulled: false });
  return mesh;
}
