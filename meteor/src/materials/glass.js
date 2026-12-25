import { DoubleSide, MeshStandardNodeMaterial } from 'three/webgpu';
import { Discard, Fn, If, abs, attribute, cameraPosition, clamp, dot, float, fract, max, min, mix, normalize, positionWorld, pow, select, sin, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3 } from 'three/tsl';
import { dusted } from './dusted.js';

const hash = (v) => fract(sin(v.mul(127.1).add(3.7)).mul(43758.5453));
const between = (v, from, to) => step(from, v).mul(step(v, to));
const WINDOW = 4.2;

function room(at, look, size, seed, daylight, power, glowColor, isScreen) {
  const deep = hash(seed.add(0.11)).mul(2).add(3).toVar();
  const high = 2.75;
  const toSide = select(look.x.greaterThan(0), size, 0).sub(at.x).div(select(abs(look.x).lessThan(1e-4), 1e-4, look.x));
  const toFloor = select(look.y.greaterThan(0), high, 0).sub(at.y).div(select(abs(look.y).lessThan(1e-4), 1e-4, look.y));
  const toBack = deep.div(max(look.z, 1e-4));
  const reach = min(toSide, min(toFloor, toBack)).max(0).toVar();
  const hit = vec3(at, 0).add(look.mul(reach)).toVar();
  const wall = mix(vec3(0.5, 0.45, 0.36), vec3(0.36, 0.42, 0.44), hash(seed.add(0.31))).toVar();
  const isFloor = step(toFloor, min(toSide, toBack)).toVar();
  const floorColor = mix(vec3(0.2, 0.12, 0.07), vec3(0.33, 0.31, 0.28), step(0.5, hash(seed.add(0.77))));
  const color = mix(wall, select(look.y.greaterThan(0), vec3(0.6), floorColor), isFloor).toVar();
  const back = step(toBack, min(toSide, toFloor));
  const across = hit.x.div(size);
  const door = back.mul(between(across, hash(seed.add(0.5)).mul(0.6), hash(seed.add(0.5)).mul(0.6).add(0.22))).mul(step(hit.y, 2.05));
  color.assign(mix(color, vec3(0.13, 0.08, 0.05), door));
  const frame = back.mul(between(across, 0.7, 0.86)).mul(between(hit.y, 1.35, 1.95)).mul(float(1).sub(door));
  color.assign(mix(color, vec3(0.1, 0.16, 0.2), frame));

  const plane = (depth, shape) => {
    const spot = at.add(look.xy.mul(depth.div(max(look.z, 0.02)))).toVar();
    If(depth.div(max(look.z, 0.02)).lessThan(reach).and(shape(spot).greaterThan(0.5)), () => {
      const share = fract(spot.x.mul(1.7).add(seed.mul(9))).mul(0.25).add(0.8);
      color.assign(mix(vec3(0.16, 0.1, 0.06), mix(vec3(0.3, 0.12, 0.08), vec3(0.1, 0.16, 0.2), hash(seed.add(0.9))), hash(seed.add(depth.floor()))).mul(share));
      hit.assign(vec3(spot, depth));
    });
  };
  const [one, two] = [hash(seed.add(0.21)), hash(seed.add(0.43))];
  plane(deep.mul(0.75), (s) => between(s.x, one.mul(size).mul(0.6), one.mul(size).mul(0.6).add(1.3)).mul(step(s.y, two.mul(1.1).add(0.8))));
  plane(float(1.1), (s) => between(s.x, two.mul(size).mul(0.5), two.mul(size).mul(0.5).add(1.5)).mul(step(s.y, one.mul(0.3).add(0.7))));
  const fall = daylight.mul(float(1).div(hit.z.mul(hit.z).mul(0.42).add(1))).mul(smoothstep(-0.6, 0.5, hit.x).mul(smoothstep(-0.6, 0.5, size.sub(hit.x))).mul(0.4).add(0.6));
  const low = step(hash(seed.add(0.57)), 0.35);
  const lampAt = vec3(
    size.mul(hash(seed.add(0.13)).mul(0.6).add(0.2)),
    mix(mix(float(2.3), float(1.15), low), float(0.9), isScreen),
    deep.mul(mix(hash(seed.add(0.91)).mul(0.35).add(0.35), float(0.75), isScreen)),
  ).toVar();
  const span = hit.sub(lampAt).toVar();
  // Furniture between the window and the lamp shows its unlit side.
  const behind = step(hit.z, lampAt.z.sub(0.25)).mul(step(hit.z, deep.sub(0.05))).mul(step(0.05, hit.y)).mul(step(0.05, hit.x)).mul(step(hit.x, size.sub(0.05)));
  const under = step(high - 0.02, hit.y).mul(0.35);
  const lit = float(2.2).div(dot(span, span).mul(0.55).add(1)).add(0.16).mul(float(1).sub(behind.mul(0.7))).mul(float(1).sub(under));
  const origin = vec3(at, 0);
  const passing = clamp(dot(lampAt.sub(origin), look).div(dot(look, look)), 0, reach);
  const miss = origin.add(look.mul(passing)).sub(lampAt).toVar();
  const shade = smoothstep(0.2, 0.13, vec3(miss.x, miss.y.mul(1.4), miss.z).length()).mul(1.3).mul(float(1).sub(isScreen));
  return color.mul(fall.mul(0.5).add(daylight.mul(0.012))).add(glowColor.mul(color.mul(lit).add(shade)).mul(power));
}

export function createGlassMaterial(fields, pieces, sky, { clear = false, dark = false } = {}) {
  const material = new MeshStandardNodeMaterial();
  material.side = DoubleSide;
  const nodes = pieces.nodes();
  material.positionNode = nodes.position();
  const extra = varying(attribute('extra', 'vec4'));
  const tint = varying(attribute('look', 'vec4'));
  const n = normalize(nodes.normal).toVar();
  const p = positionWorld;
  const wobble = texture(fields.chop, extra.xy.div(6).add(extra.w.mul(7))).yz.mul(0.00022).toVar();
  const lean = hash(extra.w.add(0.05)).sub(0.5).mul(0.03);
  const bent = normalize(n.add(vec3(wobble.x.add(lean), wobble.y, wobble.x.add(lean)))).toVar();
  const smear = texture(fields.chop, vec2(extra.x.div(1.7), extra.y.div(3)).add(extra.w)).r.mul(0.5).add(0.5).saturate();
  const got = dusted(fields, { p, n, color: vec3(0.32, 0.3, 0.26), rough: float(0.035).add(smear.mul(0.05)) });
  const cover = got.dirt.mul(smoothstep(0.1, 0.9, smear)).add(smear.mul(0.035)).saturate();
  const daylight = float(sky.skyLight * 0.6 + sky.sunLight * 0.03).mul(tint.b.mul(tint.b)).toVar();
  const eye = normalize(p.sub(cameraPosition)).toVar();
  const broken = nodes.state.lessThan(0.75);
  const shards = dark ? texture(fields.chop, vec2(nodes.rest.z.add(nodes.rest.x), nodes.rest.y).div(4.7)).r.greaterThan(0.18) : Fn(() => {
    const spokes = abs(fract(extra.x.mul(3.1).add(sin(extra.y.mul(7)).mul(0.6))).sub(0.5)).mul(2);
    const edge = min(min(extra.x, extra.z.sub(extra.x)), min(extra.y.sub(0.9), float(2.3).sub(extra.y)));
    return edge.lessThan(spokes.mul(0.28));
  })();
  const face = pow(float(1).sub(abs(dot(eye, bent)).saturate()), 5).mul(0.9).add(0.06);
  if (clear) {
    material.transparent = true;
    material.depthWrite = false;
    material.opacityNode = Fn(() => {
      Discard(broken.and(shards.not()));
      return face.mul(1.5).add(cover).add(dark ? tint.r.mul(0.3) : 0.08).saturate();
    })();
    material.colorNode = mix(vec3(0.02, 0.025, 0.025), got.color, cover);
  } else {
    const inward = Fn(() => {
      const along = vec3(n.z.negate(), 0, n.x);
      const look = vec3(dot(eye, along), eye.y, dot(eye, n).negate().max(0.02)).toVar();
      const code = tint.r;
      const isScreen = step(0.9, code);
      const glowColor = mix(mix(vec3(1, 0.66, 0.34), vec3(1, 0.4, 0.09), smoothstep(0.2, 0.8, code)), vec3(0.22, 0.38, 0.75), isScreen).toVar();
      // Against a front in full sun the same lamp looks faint.
      const faint = float(1).sub(max(0, dot(n, vec3(sky.sun.x, sky.sun.y, sky.sun.z))).mul(0.6));
      const power = step(0.1, code).mul(hash(extra.w.add(0.61)).mul(1.1).add(0.65)).mul(faint).mul(fields.lamps.on(p.xz)).mul(WINDOW).toVar();
      const seen = room(extra.xy, look, extra.z, extra.w, daylight, power, glowColor, isScreen).toVar();
      // What a lamp sends through cloth that hangs in front of it.
      const through = (color, part) => glowColor.mul(color).mul(power).mul(part);
      const drawn = hash(extra.w.add(0.83)).toVar();
      const near = extra.xy.add(look.xy.mul(float(0.09).div(look.z))).toVar();
      const share = near.x.div(extra.z).toVar();
      const width = select(drawn.lessThan(0.45), hash(extra.w.add(0.17)).mul(0.2).add(0.17), 0);
      const cloth = max(step(share, width.add(0.12)), step(float(0.88).sub(width), share)).mul(step(0.001, width));
      const folds = sin(near.x.mul(34).add(sin(near.y.mul(2)).mul(1.5))).mul(0.22).add(0.72);
      const clothColor = mix(vec3(0.62, 0.58, 0.5), mix(vec3(0.42, 0.2, 0.13), vec3(0.2, 0.3, 0.32), hash(extra.w.add(0.7))), step(0.55, hash(extra.w.add(0.9))));
      const thin = mix(float(0.6), float(0.16), step(0.55, hash(extra.w.add(0.9))));
      const woven = clothColor.mul(folds);
      seen.assign(mix(seen, woven.mul(daylight).mul(0.42).add(through(woven, thin.mul(folds))), cloth));
      const hem = hash(extra.w.add(0.27)).mul(1.5).add(0.7);
      const slats = step(0.45, drawn).mul(step(drawn, 0.68)).mul(step(hem, near.y));
      const gap = smoothstep(0.05, 0.5, fract(near.y.div(0.05)));
      const slat = vec3(0.5, 0.48, 0.43);
      seen.assign(mix(seen, slat.mul(gap.mul(0.6).add(0.3)).mul(daylight).mul(0.5).add(through(slat, float(0.85).sub(gap.mul(0.7)))), slats));
      const net = step(0.68, drawn).mul(step(drawn, 0.82)).mul(0.62);
      const weave = sin(near.x.mul(22)).mul(0.12).add(0.8);
      return mix(seen, vec3(0.5).mul(weave).mul(daylight).mul(0.4).add(through(vec3(0.6), weave.mul(0.55))), net);
    })();
    const whole = select(broken.and(shards.not()), 0, 1);
    material.colorNode = mix(vec3(0.004), got.color, cover);
    material.emissiveNode = inward.mul(float(1).sub(cover)).mul(mix(1, float(1).sub(face), whole));
    material.aoNode = whole.mul(tint.g.mul(0.75).add(0.25));
  }
  material.roughnessNode = got.rough.clamp(0.035, 1);
  material.metalnessNode = float(0);
  material.normalNode = transformNormalToView(bent);
  return material;
}
