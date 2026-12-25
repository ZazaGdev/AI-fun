import { BufferAttribute, BufferGeometry, Mesh, MeshPhysicalNodeMaterial, Vector2 } from 'three/webgpu';
import { Fn, If, abs, atan, attribute, cameraPosition, dot, float, fract, hash, log, max, mix, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, transformNormalToView, uniform, varying, vec2, vec3 } from 'three/tsl';
import { HARBOUR, WALL_X, groundHeight, inHarbour } from '../ground/height.js';

const DEEP_BODY = vec3(0.008, 0.022, 0.03);
const SHALLOW_BODY = vec3(0.05, 0.085, 0.07);
const FOAM = vec3(0.55, 0.56, 0.55);
const GLINT = 2.9;
const SKY_KNEE = 1.1;
const SKY_TOP = 2;

const turnBy = (v, angle) => vec2(v.x.mul(Math.cos(angle)).sub(v.y.mul(Math.sin(angle))), v.x.mul(Math.sin(angle)).add(v.y.mul(Math.cos(angle))));

const tile = (map, at, size, angle) => turnBy(texture(map, turnBy(at, angle).div(size)).yz, -angle);

// A true planar reflection would draw the town a second time, and only the dark hulls are missed.
function hulls(boats, p, ray) {
  return Fn(() => {
    const dark = float(0).toVar();
    If(p.x.lessThan(62).and(p.z.greaterThan(HARBOUR.z0 - 4)).and(p.z.lessThan(HARBOUR.z1 + 4)), () => {
      for (const { x, z, yaw, wide, high, long } of boats) {
        const radii = vec3(wide / 2, high, long / 2);
        const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
        const inHull = (v) => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c))).div(radii);
        const from = inHull(p.sub(vec3(x, 0.15, z)));
        const along = inHull(ray);
        const near = max(0, dot(from, along).negate().div(dot(along, along)));
        dark.assign(max(dark, smoothstep(1.2, 0.8, from.add(along.mul(near)).length())));
      }
    });
    return dark;
  })();
}

// Single flashes on a grid that is even on the screen at every distance, so that none is ever smaller than a pixel.
function sparkle(p, odds, chop, shift, sun, time) {
  // Clumps that travel with the small waves, so that dark water lies between the flashes.
  const clump = texture(chop, turnBy(p.xz, 0.4).div(vec2(9, 6)).add(shift.mul(23))).a.add(texture(chop, turnBy(p.xz, -0.8).div(31).add(shift.mul(9))).x.mul(0.6));
  const chance = odds.mul(smoothstep(-0.55, 0.45, clump).mul(1.5).add(0.12)).min(0.93);
  const eye = p.xz.sub(vec2(cameraPosition.x, cameraPosition.z));
  const ahead = normalize(vec2(sun.x, sun.z));
  const bearing = atan(eye.x.mul(ahead.y).sub(eye.y.mul(ahead.x)), dot(eye, ahead));
  const dip = cameraPosition.y.sub(p.y).div(eye.length().max(1));
  const even = vec2(bearing.div(0.0064), log(dip.add(0.1)).div(0.013));
  // Each row is slid along, or the flashes stand in columns.
  const grid = vec2(even.x.add(hash(even.y.floor().add(512)).mul(7)), even.y).toVar();
  // Small numbers, because above 2^24 a float cannot tell neighbouring cells apart.
  const cell = grid.floor().add(vec2(1024, 512)).toVar();
  const id = cell.x.add(cell.y.mul(2048)).toVar();
  const lot = hash(id);
  const jitter = vec2(hash(id.add(17)), hash(id.add(31))).sub(0.5).mul(0.35);
  const flash = sin(time.mul(hash(id.add(53)).mul(4).add(3)).add(hash(id.add(71)).mul(6.283))).mul(0.35);
  const lit = smoothstep(-0.05, 0.05, chance.sub(lot.mul(flash.add(1)).mul(0.85).add(0.07)));
  const size = hash(id.add(97)).mul(0.9).add(0.7);
  const flash2 = smoothstep(1.1, 0.25, fract(grid).sub(0.5).sub(jitter).mul(vec2(1.5, 2.3)).length().div(size));
  return lit.mul(flash2).mul(size);
}

function lines(edges) {
  const out = [];
  for (const [from, to, step] of edges) for (let v = from; v < to - 1e-6; v += step) out.push(v);
  out.push(edges.at(-1)[1]);
  return out;
}

function grid() {
  const far = [];
  for (let x = -130, step = 3.5; x > -6500; x -= step, step *= 1.08) far.push(x);
  const xs = [...far.reverse(), ...lines([[-126, -60, 3], [-60, WALL_X - 0.1, 1.6]])];
  const sides = [];
  for (let z = 230, step = 3; z < 6500; z += step, step *= 1.08) sides.push(z);
  const zs = [...sides.map((z) => -z).reverse(), ...lines([[-226, HARBOUR.z0 + 0.05, 2.5], [HARBOUR.z0 + 0.05, HARBOUR.z1 - 0.05, 2], [HARBOUR.z1 - 0.05, 227, 2.5]]), ...sides];
  const [nx, nz] = [xs.length, zs.length];
  const position = new Float32Array(nx * nz * 3);
  const depth = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    position[k * 3] = xs[i];
    position[k * 3 + 2] = zs[j];
    // Under the town there is no water, and a negative depth tells the shader to leave these points flat and hidden.
    const dry = xs[i] > 2 && !inHarbour(xs[i], zs[j]) && groundHeight(xs[i], zs[j]) > 0.45;
    depth[k] = dry ? -1 : -groundHeight(xs[i], zs[j]);
  }
  const index = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i;
    const corners = [a, a + nx, a + 1, a + nx + 1];
    if (corners.every((c) => depth[c] < 0)) continue;
    index.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('depth', new BufferAttribute(depth, 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export function createSea({ tiles, chop, sky, boats = [] }) {
  const material = new MeshPhysicalNodeMaterial();
  const shift = uniform(new Vector2());
  const time = uniform(0);
  const [swell, short] = tiles.textures;
  const [long, near] = tiles.sizes;
  const at = positionGeometry.xz;
  // Swell left standing at the edge cuts the beach in the teeth of the grid.
  const calm = smoothstep(-0.2, 2.5, attribute('depth', 'float')).mul(0.95).add(0.05);
  const reach = at.sub(vec2(cameraPosition.x, cameraPosition.z)).length();
  const rise = texture(swell, at.div(long), 0).x.add(texture(short, at.div(near), 0).x).mul(calm).mul(smoothstep(1400, 250, reach));
  material.positionNode = positionGeometry.add(vec3(0, rise, 0));

  const p = positionWorld;
  const depth = varying(attribute('depth', 'float'));
  const away = p.sub(cameraPosition).length();
  const steady = smoothstep(-0.2, 2.5, depth).mul(0.75).add(0.25);
  // Large slow patches, because wind never lies evenly on water and an even field shows its tiles.
  const gusts = texture(chop, turnBy(p.xz, 0.6).div(690).add(shift.mul(0.4))).a.mul(0.7).add(texture(chop, turnBy(p.xz, -1.1).div(233).add(shift)).x.mul(0.5));
  const wind = smoothstep(-0.45, 0.5, gusts).toVar();
  const other = smoothstep(50, 380, away);
  const swellFade = mix(float(1), float(0.22), smoothstep(250, 1300, away));
  const shortFade = smoothstep(700, 90, away);
  const slope = tile(swell, p.xz, long, 0).mul(mix(float(1.1), float(0.3), other))
    .add(tile(swell, p.xz, long * 2.37, 0.71).mul(mix(float(0.45), float(1), other))).mul(swellFade)
    .add(tile(short, p.xz, near, 0).mul(mix(float(0.9), float(0.25), other))
      .add(tile(short, p.xz, near * 2.9, -0.93).mul(mix(float(0.4), float(0.9), other))).mul(shortFade))
    .add(tile(short, p.xz, 5.3, 1.9).mul(smoothstep(120, 10, away).mul(0.6)))
    .add(tile(short, p.xz.add(shift.mul(40)), 1.9, -0.5).mul(smoothstep(55, 6, away).mul(0.45)))
    .add(texture(chop, p.xz.div(211).add(shift)).yz.mul(0.0004))
    .mul(steady).mul(mix(float(0.45), float(1.3), wind)).toVar();
  const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
  const lace = texture(chop, p.xz.div(3.7).add(shift.mul(9))).x;
  const surge = texture(chop, p.xz.div(29).add(shift.mul(3))).a;
  const slow = texture(chop, p.xz.div(83).add(shift)).a;
  // From far off the fine pattern turns into rows of equal shapes, so there only its mean is left.
  const fine = mix(smoothstep(-0.1, 0.55, lace), float(0.6), smoothstep(25, 120, away));
  const wobbled = depth.add(surge.mul(0.1)).add(slow.mul(0.09));
  const swollen = smoothstep(-0.35, 0.45, slow.add(surge.mul(0.5)));
  const line = (at, from, to) => smoothstep(mix(float(from), float(to), swollen), 0, abs(wobbled.sub(at)));
  const broken = (size, turn) => smoothstep(-0.2, 0.35, texture(chop, p.xz.div(size).add(turn).add(shift.mul(4))).a);
  const foam = max(line(0.03, 0.035, 0.15).mul(broken(19, 0.2).mul(0.7).add(0.3)), line(0.34, 0.02, 0.09).mul(broken(27, 0.6)).mul(0.7))
    .max(line(0.7, 0.015, 0.06).mul(broken(33, 0.45)).mul(0.4)).mul(fine).mul(smoothstep(-0.2, -0.05, depth)).toVar();
  const body = mix(SHALLOW_BODY, DEEP_BODY, smoothstep(0.1, 3.4, depth));
  material.colorNode = mix(body, FOAM, foam);
  material.colorNode = mix(body, FOAM, foam);
  material.roughnessNode = float(0.9);
  material.metalnessNode = float(0);
  // The light of the surface is reckoned below, because a smooth sheet under this sun burns out into one white patch.
  material.specularIntensityNode = float(0);
  material.normalNode = transformNormalToView(normal);

  const sun = vec3(sky.sun.x, sky.sun.y, sky.sun.z);
  const eye = normalize(cameraPosition.sub(p)).toVar();
  const facing = max(dot(normal, eye), 0.02);
  const mirrored = normalize(eye.negate().add(normal.mul(dot(normal, eye).mul(2)))).toVar();
  // Waves too small to see tilt the mirrored ray up, more where the wind roughens the water.
  const lifted = normalize(vec3(mirrored.x, mirrored.y.max(0).add(0.015).add(wind.mul(0.13).mul(smoothstep(15, 350, away))), mirrored.z));
  const seen = sky.skyAt(lifted).toVar();
  const lum = seen.dot(vec3(0.3, 0.59, 0.11)).max(0.001);
  const eased = lum.min(SKY_KNEE).add(float(1).sub(lum.sub(SKY_KNEE).max(0).div(SKY_TOP - SKY_KNEE).negate().exp()).mul(SKY_TOP - SKY_KNEE));
  const fresnel = float(1).sub(facing).pow(5).mul(0.98).add(0.02).min(mix(float(0.78), float(0.55), smoothstep(40, 500, away)));
  const mirror = mix(seen.mul(eased.div(lum)), vec3(0.018, 0.016, 0.014), hulls(boats, p, mirrored));

  // Wider across than a true mirror would be, or so low a sun draws a road too thin to follow.
  const half = normalize(eye.add(sun));
  const need = half.xz.div(half.y.max(0.02)).negate().sub(slope);
  const ahead = normalize(vec2(sun.x, sun.z));
  const miss = vec2(dot(need, ahead), need.x.mul(ahead.y).sub(need.y.mul(ahead.x)));
  const spread = mix(float(0.068), float(0.11), smoothstep(10, 600, away)).mul(wind.mul(0.6).add(0.7));
  const chance = dot(miss.div(vec2(spread, spread.mul(3.4))), miss.div(vec2(spread, spread.mul(3.4)))).negate().exp().toVar();
  const joined = smoothstep(350, 2200, away);
  const flashes = mix(sparkle(p, chance, chop, shift, sun, time), chance.mul(0.3), joined).add(chance.mul(0.05).mul(smoothstep(60, 600, away)));
  const gold = vec3(1, 0.58, 0.2).mul(flashes.mul(GLINT));

  material.emissiveNode = mirror.mul(fresnel).add(gold).mul(float(1).sub(foam))
    // The far sea would mirror the dark ground of the environment picture through steep waves, so the horizon colour fills in.
    .add(sky.haze.mul(smoothstep(600, 3500, away).mul(0.04)));

  const mesh = new Mesh(grid(), material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return {
    mesh,
    update(now) {
      tiles.update(now);
      time.value = now % 600;
      shift.value.set((now * 0.0021) % 1, (now * 0.0013) % 1);
    },
  };
}
