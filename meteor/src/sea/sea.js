import { BufferAttribute, BufferGeometry, Mesh, MeshPhysicalNodeMaterial, Vector2 } from 'three/webgpu';
import { Fn, If, abs, attribute, cameraPosition, dot, exp2, float, floor, fract, hash, log2, max, mix, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, transformNormalToView, uint, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { HARBOUR, HIT, PIER, WALL_X, groundHeight, inHarbour } from '../ground/height.js';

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

// Speed of the front far out and what it lags at first, fitted to the table of arrivals because the shader has none.
const PASSES = { speed: 350, late: 60 };

function ruffled(p, { since, front }, chop, short, shift) {
  return Fn(() => {
    const out = vec4(0).toVar();
    // A branch on the time alone, because a texture may not be read in a branch that differs from pixel to pixel.
    If(since.greaterThan(0).and(since.lessThan(14)), () => {
      const away = p.xz.sub(vec2(HIT.x, HIT.z)).length();
      // Ragged at several sizes, because otherwise it is a circle drawn with compasses.
      const d = away.add(texture(chop, p.xz.div(290)).a.mul(20)).add(texture(chop, p.xz.div(77).add(0.6)).x.mul(9))
        .add(texture(chop, p.xz.div(19).add(0.2)).a.mul(4)).toVar();
      const behind = front.sub(d).toVar();
      const gusty = texture(chop, p.xz.div(137).add(0.3)).a.mul(0.9).add(0.7).clamp(0.2, 1);
      const paws = smoothstep(-0.5, 0.4, texture(chop, p.xz.div(23).add(0.8)).x.add(texture(chop, p.xz.div(8)).a.mul(0.6)));
      const patch = gusty.mul(paws.mul(0.55).add(0.45)).toVar();
      // Weaker in the harbour, because its pier shelters it.
      const open = mix(float(0.6), float(1), smoothstep(-16, -10, p.x).oneMinus().max(smoothstep(HARBOUR.z0 - 3, HARBOUR.z0 + 3, p.z).oneMinus()).max(smoothstep(PIER.z0, PIER.z1, p.z)));
      const reach = smoothstep(620, 430, away).mul(open).toVar();
      const band = smoothstep(-2, 2, behind).mul(smoothstep(23, 9, behind)).mul(reach).mul(patch.mul(1.25)).toVar();
      const torn = smoothstep(-0.1, 0.4, texture(chop, p.xz.div(9).add(shift.mul(9))).a.add(texture(chop, p.xz.div(3.1)).x.mul(0.5)));
      // Gone sooner than the band, because a pale line far off reads as drawn.
      const spray = smoothstep(11, 17, behind).mul(smoothstep(33, 20, behind)).mul(torn).mul(reach).mul(gusty).mul(smoothstep(520, 280, away));
      const age = since.sub(d.sub(PASSES.late).max(0).div(PASSES.speed));
      const after = smoothstep(6, 18, behind).mul(smoothstep(9, 3, age)).mul(reach).mul(patch);
      const rough = band.add(after.mul(0.32)).saturate().toVar();
      const slope = tile(short, p.xz.add(shift.mul(60)), 3.9, 0.9).add(tile(short, p.xz.sub(shift.mul(45)), 9.7, -2.1)).mul(rough.mul(1.6));
      out.assign(vec4(slope, rough, spray));
    });
    return out;
  })();
}

// Flashes lie in cells fixed to the water. A cell grows with the distance so that no flash is smaller than a pixel, and two
// sizes are blended, because one size chosen by distance would pop as the camera moves.
function sparkle(p, odds, second, chop, shift, sun, time) {
  // Clumps that travel with the small waves, so that dark water lies between the flashes.
  const clump = texture(chop, turnBy(p.xz, 0.4).div(vec2(9, 6)).add(shift.mul(23))).a.add(texture(chop, turnBy(p.xz, -0.8).div(31).add(shift.mul(9))).x.mul(0.6));
  const broken = smoothstep(-0.55, 0.45, clump).mul(1.5).add(0.12).toVar();
  const chance = odds.mul(broken).min(0.93).toVar();
  const other = second.mul(broken).min(0.93).toVar();
  const ahead = normalize(vec2(sun.x, sun.z));
  const spot = vec2(p.x.mul(ahead.y).sub(p.z.mul(ahead.x)), dot(p.xz, ahead)).toVar();
  const eye = p.xz.sub(vec2(cameraPosition.x, cameraPosition.z)).length().max(1).toVar();
  const dip = cameraPosition.y.sub(p.y).max(0.3).div(eye).max(0.004);
  // Cells about eight pixels wide and five high, seen from a camera that looks along the water.
  const across = log2(eye.mul(0.018).max(0.09)).toVar();
  const along = log2(eye.mul(0.0066).div(dip).max(0.16)).toVar();
  const [fx, fz] = [smoothstep(0.2, 0.8, fract(across)).toVar(), smoothstep(0.2, 0.8, fract(along)).toVar()];

  const layer = (i, j) => {
    const [lx, lz] = [floor(across).add(i), floor(along).add(j)];
    const even = spot.div(vec2(exp2(lx), exp2(lz))).toVar();
    // Bent, because straight rows of cells show as ruled lines in the glitter.
    const at = vec2(even.x, even.y.add(sin(even.x.mul(0.83).add(sin(even.x.mul(0.31).add(lx)).mul(3))).mul(0.6))).toVar();
    const row = floor(at.y).toVar();
    const level = uint(lx.add(32)).mul(uint(64)).add(uint(lz.add(32))).toVar();
    // Each row is slid along, or the flashes stand in columns.
    const slid = at.x.add(hash(uint(row.add(1048576)).add(level.mul(uint(2654435761)))).mul(7)).toVar();
    const id = uint(floor(slid).add(1048576)).mul(uint(73856093)).bitXor(uint(row.add(1048576)).mul(uint(19349663))).add(level.mul(uint(83492791))).toVar();
    const lot = hash(id);
    const jitter = vec2(hash(id.add(uint(17))), hash(id.add(uint(31)))).sub(0.5).mul(0.3);
    const flash = sin(time.mul(hash(id.add(uint(53))).mul(4).add(3)).add(hash(id.add(uint(71))).mul(6.283))).mul(0.4);
    const need = lot.mul(flash.add(1)).mul(0.85).add(0.07).toVar();
    const lit = vec2(smoothstep(-0.12, 0.12, chance.sub(need)), smoothstep(-0.12, 0.12, other.sub(need)));
    const size = hash(id.add(uint(97))).mul(0.55).add(0.65);
    const from = vec2(fract(slid), fract(at.y)).sub(0.5).sub(jitter);
    const soft = smoothstep(1, 0.15, from.div(vec2(0.46, 0.38).mul(size)).length());
    return lit.mul(soft).mul(size);
  };
  return mix(mix(layer(0, 0), layer(1, 0), fx), mix(layer(0, 1), layer(1, 1), fx), fz);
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

export function createSea({ tiles, chop, sky, strike, boats = [] }) {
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
  const waves = tile(swell, p.xz, long, 0).mul(mix(float(1.1), float(0.3), other))
    .add(tile(swell, p.xz, long * 2.37, 0.71).mul(mix(float(0.45), float(1), other))).mul(swellFade)
    .add(tile(short, p.xz, near, 0).mul(mix(float(0.9), float(0.25), other))
      .add(tile(short, p.xz, near * 2.9, -0.93).mul(mix(float(0.4), float(0.9), other))).mul(shortFade))
    .add(tile(short, p.xz, 5.3, 1.9).mul(smoothstep(120, 10, away).mul(0.6)))
    .add(tile(short, p.xz.add(shift.mul(40)), 1.9, -0.5).mul(smoothstep(55, 6, away).mul(0.45)))
    .add(texture(chop, p.xz.div(211).add(shift)).yz.mul(0.0004))
    .mul(steady).mul(mix(float(0.45), float(1.3), wind)).toVar();
  const struck = ruffled(p, strike, chop, short, shift).toVar();
  const rough = struck.z;
  const slope = waves.add(struck.xy).toVar();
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
    .max(line(0.7, 0.015, 0.06).mul(broken(33, 0.45)).mul(0.4)).mul(fine).mul(smoothstep(-0.2, -0.05, depth))
    .max(struck.w.mul(0.75).mul(smoothstep(0, 0.3, depth))).toVar();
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
  const lifted = normalize(vec3(mirrored.x, mirrored.y.max(0).add(0.015).add(wind.mul(0.13).mul(smoothstep(15, 350, away))).add(rough.mul(0.22)), mirrored.z));
  const seen = sky.skyAt(lifted).toVar();
  const lum = seen.dot(vec3(0.3, 0.59, 0.11)).max(0.001);
  const eased = lum.min(SKY_KNEE).add(float(1).sub(lum.sub(SKY_KNEE).max(0).div(SKY_TOP - SKY_KNEE).negate().exp()).mul(SKY_TOP - SKY_KNEE));
  const fresnel = float(1).sub(facing).pow(5).mul(0.98).add(0.02).min(mix(float(0.78), float(0.55), smoothstep(40, 500, away)));
  // Darkened outright, because from far off the waves of the band cannot be seen and only the lost sky light shows it.
  const mirror = mix(seen.mul(eased.div(lum)), vec3(0.018, 0.016, 0.014), hulls(boats, p, mirrored)).mul(float(1).sub(rough.mul(0.55)));

  // Wider across than a true mirror would be, or so low a sun draws a road too thin to follow.
  const half = normalize(eye.add(sun));
  const need = half.xz.div(half.y.max(0.02)).negate().sub(slope);
  const ahead = normalize(vec2(sun.x, sun.z));
  const miss = vec2(dot(need, ahead), need.x.mul(ahead.y).sub(need.y.mul(ahead.x)));
  const spread = mix(float(0.068), float(0.11), smoothstep(10, 600, away)).mul(wind.mul(0.6).add(0.7)).mul(rough.mul(1.8).add(1));
  // Wider and dimmer, because rough water spreads the same light over more of the sea.
  const chance = dot(miss.div(vec2(spread, spread.mul(3.4))), miss.div(vec2(spread, spread.mul(3.4)))).negate().exp().div(rough.mul(2.5).add(1)).toVar();
  const joined = smoothstep(350, 2200, away);
  // The second road, of the meteor's head. It stands high, so only steep waves mirror it and the road is far wider.
  const headHalf = normalize(eye.add(normalize(sky.head.at.sub(p))));
  const headNeed = headHalf.xz.div(headHalf.y.max(0.02)).negate().sub(slope);
  const headMiss = headNeed.div(spread.mul(2.6));
  const headChance = dot(headMiss, headMiss).negate().exp().toVar();
  const cells = sparkle(p, chance, headChance, chop, shift, sun, time).toVar();
  const flashes = mix(cells.x, chance.mul(0.3), joined).add(chance.mul(0.05).mul(smoothstep(60, 600, away)));
  const headFlashes = mix(cells.y, headChance.mul(0.3), joined).add(headChance.mul(0.06));
  const headRoad = sky.head.color.mul(sky.head.power.mul(headFlashes.mul(0.22).add(mirrored.sub(sky.head.toward).length().div(-0.3).exp().mul(0.012))));
  // Weaker further off, where dense bright flashes come out of the smoothing over time with green and blue fringes.
  const gold = mix(vec3(1, 0.66, 0.32), vec3(1, 0.56, 0.3), smoothstep(30, 220, away)).mul(flashes.mul(mix(float(GLINT), float(0.7), smoothstep(20, 160, away))));

  material.emissiveNode = mirror.mul(fresnel).add(gold).add(headRoad).mul(float(1).sub(foam))
    // The far sea would mirror the dark ground of the environment picture through steep waves, so the horizon colour fills in.
    .add(sky.haze.mul(smoothstep(600, 3500, away).mul(0.04)))
    // Added as light of its own, because flat foam under so low a sun stays grey and spray above the water would catch the sky.
    .add(sky.haze.mul(struck.w.mul(0.3)));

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
