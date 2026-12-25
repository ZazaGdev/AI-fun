// Sheets and ropes beside the drops, because water leaves a body in one piece and only then breaks up.
import { BufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, Vector4 } from 'three/webgpu';
import {
  abs, cameraPosition, cross, float, fract, fwidth, instanceIndex, int, length, max, mix, normalize, positionGeometry, saturate, sin, cos,
  smoothstep, uniform, uniformArray, varying, vec2, vec3,
} from 'three/tsl';
import { ownSpeed } from '../picture/frame.js';
import { GRAVITY, POOL } from '../place/river-shape.js';
import { waterTime } from '../place/water-kit.js';
import { inViewSpace } from './water-look.js';

export const RIBBON_SLOTS = 16;
export const PER_SLOT = 15;
const LASTS = 0.75;
// The source gives water for a moment and not all at once, because that is what draws a ribbon out.
const SOURCE = 0.075;

function strip(along, across) {
  const position = [];
  const index = [];
  for (let j = 0; j <= along; j++) {
    for (let i = 0; i <= across; i++) position.push(i / across - 0.5, j / along - 0.5, 0);
  }
  for (let j = 0; j < along; j++) {
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      const b = a + across + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  geometry.instanceCount = 0;
  return geometry;
}

export function createRibbons(noise, water) {
  const vectors = () => uniformArray(Array.from({ length: RIBBON_SLOTS }, () => new Vector4()), 'vec4');
  const from = vectors();
  const speed = vectors();
  const more = vectors();
  const axes = vectors();

  const index = int(instanceIndex);
  const slot = index.div(PER_SLOT);
  const k = float(index.mod(PER_SLOT));
  const A = from.element(slot);
  const B = speed.element(slot);
  const C = more.element(slot);
  const [type, end, long, seed] = [C.x, C.y, C.z, C.w];
  const axis = axes.element(slot).xyz;
  const slap = type.lessThan(2.5);
  const sheet = k.lessThan(slap.or(B.w.lessThan(0.9)).select(float(0.5), float(1.5)));
  const h = (n) => fract(sin(k.mul(n).add(seed.mul(n * 1.7 + 11)).add(n)).mul(43758.5453));
  const [h1, h2, h3, h4] = [h(12.9898), h(78.233), h(39.425), h(93.989)];

  const u = positionGeometry.x.add(0.5);
  const s = positionGeometry.y.add(0.5);
  const t = waterTime.sub(A.w).max(0);

  const turn = seed.mul(6.283).add(sheet.select(u.sub(0.5).mul(slap.select(float(2.4), float(1.3))), k.mul(2.4).add(h1.mul(1.7))));
  const flat = vec3(cos(turn), 0, sin(turn));
  const onAxis = sheet.select(u.sub(0.5).mul(0.5), h2.sub(0.5).mul(0.8));
  const lumps = sin(u.mul(13).add(seed.mul(31))).mul(0.09).add(sin(u.mul(29).add(seed.mul(7))).mul(0.05)).add(1);
  // Fanned out across the eye's view and begun at the skin, because water thrown from the middle of the fish
  // stays hidden behind it.
  const fan = sheet.select(u.sub(0.5).mul(1.2).add(k.mul(1.35).add(0.9)).add(h1.sub(0.5).mul(0.4)), k.mul(0.9).add(h1.mul(0.7)).add(seed.mul(6.283)));
  const out = normalize(axis.mul(cos(fan)).add(vec3(0, sin(fan).add(0.25), 0)).add(B.xyz.mul(h2.mul(0.6).add(0.2))));
  const origin = slap.select(A.xyz.add(flat.mul(0.05)), A.xyz.add(axis.mul(onAxis).mul(long)).add(out.mul(0.07)));
  const thrown = slap.select(
    flat.mul(h3.mul(0.8).add(0.35)).add(vec3(0, h4.mul(1.5).add(1.0), 0)),
    out.mul(sheet.select(h3.mul(0.8).add(2.7), h3.mul(2.2).add(1.7))).add(vec3(0, sheet.select(float(0.6), h4.mul(0.6)), 0)),
  ).mul(sheet.select(lumps, float(1))).mul(B.w);

  const wobble = vec3(h2.sub(0.5), h3.sub(0.5), h1.sub(0.5));
  const at = (place) => {
    const age = t.sub(place.mul(SOURCE)).max(0);
    const bent = wobble.mul(sin(place.mul(h4.mul(2).add(2.5)).add(h2.mul(6.283)))).add(wobble.zxy.mul(sin(place.mul(h1.mul(3).add(6))).mul(0.16)))
      .mul(age.mul(5).min(1)).mul(sheet.select(float(0.05), float(0.07)));
    return origin.add(thrown.mul(float(1).sub(place.mul(0.42))).mul(age)).sub(vec3(0, age.mul(age).mul(GRAVITY * 0.5), 0)).add(bent.mul(place));
  };
  const centre = at(s);
  const tangent = normalize(at(s.add(0.04)).sub(centre).add(vec3(0, 0.00001, 0)));
  const eye = cameraPosition.sub(centre);
  const side = normalize(cross(tangent, eye));

  const life = h1.mul(0.22).add(sheet.select(float(0.3), float(0.3)));
  const broken = smoothstep(0.05, 0.34, t.add(s.mul(0.05)));
  const beads = s.mul(h3.mul(20).add(34)).add(h4.mul(6.283)).add(sin(s.mul(9).add(h1.mul(6))).mul(1.6));
  // Even along its length, because beads made by the few corners of a strip come out as diamonds.
  const thick = h2.mul(h2).mul(0.009).add(0.0035).mul(float(1).sub(s.mul(0.45)));
  const across = sheet.select(vec3(0), side.mul(positionGeometry.x).mul(thick.mul(2)));
  const born = waterTime.greaterThanEqual(A.w).and(A.w.lessThanEqual(end)).and(t.lessThan(life));
  // Not under every paw, because a sheet at each splash reads as a pattern.
  const shown = born.and(sheet.not().or(slap.not().or(seed.lessThan(0.75))));
  const position = shown.select(centre.add(across), A.xyz);

  const uv = varying(vec2(u, s));
  const world = varying(position);
  const sideInView = varying(inViewSpace(side).xy);
  const vSheet = varying(sheet.select(float(1), float(0)));
  const vSeed = varying(h1.add(seed.mul(7)));
  const vAge = varying(t.div(life));
  const vBroken = varying(broken);
  const vBeads = varying(beads);
  const far = length(eye);
  const vThick = varying(thick);
  const vFade = varying(smoothstep(1, 0.55, t.div(life)).mul(smoothstep(0.25, 0.55, far)).mul(smoothstep(-0.03, 0.04, centre.y.sub(slap.select(float(POOL), float(-99))))));
  const vFar = varying(far);

  const x = uv.x.sub(0.5).mul(2);
  const sv = uv.y;
  // The root of what is left of each swell, so that a rope breaks into beads with round ends.
  const swell = sin(vBeads).mul(0.5).add(0.5);
  const cut = vBroken.mul(0.62);
  const bead = saturate(swell.sub(cut).div(float(1.001).sub(cut))).sqrt();
  const full = mix(swell.mul(0.3).add(0.55), bead, smoothstep(0.0, 0.5, vBroken))
    .mul(saturate(float(1).sub(sv).mul(5)).sqrt()).mul(saturate(sv.mul(12)).sqrt()).max(0.001);
  const xr = x.div(full);
  const ropeAlpha = smoothstep(1.0, 0.72, abs(xr)).mul(smoothstep(0.05, 0.3, full));
  const ropeNormal = sideInView.mul(xr.clamp(-1, 1));
  const ropeLens = vThick.div(vFar).mul(1.6);

  // Stretched along the throw, because a torn sheet is drawn into fingers.
  const p = vec2(uv.x.mul(1.7).add(vSeed), uv.y.mul(1.0).add(vSeed.mul(3)).sub(vAge.mul(0.2)));
  const tone = (q) => noise(q.mul(0.55)).level(3).r;
  const value = tone(p);
  const edge = smoothstep(0.0, 0.3, uv.x).mul(smoothstep(1.0, 0.7, uv.x)).mul(smoothstep(1.0, 0.45, sv)).mul(smoothstep(0, 0.04, sv));
  const body = value.add(smoothstep(0.22, 0.0, sv).mul(0.14)).sub(float(1).sub(edge).mul(0.34));
  const holes = mix(float(0.36), float(0.66), vAge);
  // As wide as the screen needs, because a torn edge finer than a pixel sparkles like broken glass.
  const sheetMask = smoothstep(holes, holes.add(fwidth(body).mul(1.5).max(0.012)), body);
  const lip = smoothstep(holes.add(0.075), holes.add(0.01), body);
  const slope = vec2(tone(p.add(vec2(0.07, 0))).sub(value), tone(p.add(vec2(0, 0.07))).sub(value)).mul(3.5);
  const sheetNormal = slope.mul(1.3).add(slope.div(length(slope).add(0.02)).mul(lip.mul(0.8)));
  const sheetAlpha = sheetMask.mul(lip.mul(0.25).add(0.75));

  const isSheet = vSheet.greaterThan(0.5);
  const normal = isSheet.select(sheetNormal, ropeNormal);
  const lens = isSheet.select(float(0.045), max(ropeLens, float(0.008)));
  // A streak of the sky along each rope, without which only its rim is seen and it reads as a hair.
  const streak = smoothstep(0.34, 0.0, abs(xr.add(0.28))).mul(smoothstep(0.35, 0.8, noise(vec2(sv.mul(2.3), vSeed)).r)).mul(0.22)
    .add(smoothstep(1.0, 0.2, abs(xr)).mul(0.035));
  const colour = water.seen(normal, lens, world).add(vec3(0.55, 0.68, 0.85).mul(isSheet.select(float(0.02), streak)));
  const glints = smoothstep(0.66, 0.82, noise(p.mul(2.2).add(vec2(vAge, 0))).level(2).a).mul(lip).mul(isSheet.select(float(0.5), float(0)));

  const material = new MeshBasicNodeMaterial({ name: 'ribbons', transparent: true, depthWrite: false, side: 2 });
  material.positionNode = position;
  // Whitened where it is torn, because a ragged edge scatters the light behind it on every side.
  const scattered = lip.mul(isSheet.select(float(0.09), float(0)));
  material.colorNode = colour.add(vec3(0.9, 0.95, 1).mul(glints.add(scattered)));
  material.opacityNode = saturate(isSheet.select(sheetAlpha, ropeAlpha).mul(vFade));
  material.alphaTest = 0.004;
  const velocity = thrown.sub(vec3(0, t.mul(GRAVITY), 0));
  material.mrtNode = ownSpeed(position, position.sub(velocity.mul(1 / 60)));

  const geometry = strip(30, 10);
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { frustumCulled: false, renderOrder: 4, visible: false });

  let list = [];
  const write = () => {
    list.forEach((one, i) => {
      from.array[i].set(...one.at, one.time);
      // Only the fish's own burst names an axis, and what a paw throws up beside it is the lesser water.
      speed.array[i].set(...one.velocity, one.along ? 1 : 0.65);
      more.array[i].set(one.type, one.end, one.length, one.seed);
      axes.array[i].set(...(one.along ?? [1, 0, 0]), 0);
    });
    geometry.instanceCount = list.length * PER_SLOT;
    mesh.visible = list.length > 0;
  };

  return {
    mesh,
    add({ type, at: place, velocity: way, time, length: size = 0.5, seed: own = 0.5, key, along }) {
      list.push({ type, at: place, velocity: way, time, length: size, seed: own, key, along, end: 1e6 });
      if (list.length > RIBBON_SLOTS) list.shift();
    },
    update(time) {
      list = list.filter((one) => time - one.time < LASTS);
      write();
    },
    clear() {
      list = [];
      write();
    },
  };
}
