import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, Vector4 } from 'three/webgpu';
import { attribute, cameraViewMatrix, dFdx, dFdy, float, fwidth, int, length, luminance, mix, mx_noise_float, normalize, positionGeometry, positionWorld, smoothstep, step, texture, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { earthAt } from '../field/soil.js';
import { PLANKS as WOOD } from '../materials/library.js';
import { marked } from '../picture/frame.js';
import { CASE, DRUM, OUT, UP } from './board-place.js';
import { NAILS, POST } from './board-shape.js';
import { MINUS, REACH, SPAN } from './numerals.js';
import { rustAt } from './plates.js';

// Where the clean planks of the picture begin, in shares of its width; each is 0.105 wide.
const STRIPS = [0.0615, 0.17, 0.282, 0.396, 0.506, 0.618, 0.73, 0.843];
const SOIL = [0.052, 0.036, 0.023];

const viewOf = (world) => cameraViewMatrix.mul(vec4(world, 0)).xyz;

export function woodMaterial(library) {
  const wood = varying(attribute('aWood', 'vec4'));
  const local = varying(attribute('aLocal', 'vec3'));
  const end = varying(attribute('aEnd', 'float'));
  const cap = varying(attribute('aCap', 'float'));
  const upright = wood.w.sub(POST).abs().lessThan(0.5);
  const own = wood.z;
  const along = wood.x;
  const across = wood.y;

  const strip = uniformArray(STRIPS).element(int(own.add(0.5)));
  const uv = vec2(strip.add(0.052).mul(2).add(across), along.add(own.mul(0.37)));
  const grain = library.layer(WOOD, uv, 2);

  const lum = luminance(grain.color).min(0.13);
  const silver = vec3(1.02, 0.97, 0.87).mul(lum.mul(2.0).add(0.018));
  const patchy = mx_noise_float(vec3(along.mul(2.6), across.mul(21), own.mul(5.3))).add(mx_noise_float(vec3(along.mul(11), across.mul(64), own)).mul(0.45));
  const endness = smoothstep(0.2, 0, end);
  const high = smoothstep(0.3, 0.55, local.y);
  const weathered = smoothstep(-0.45, 0.55, patchy.add(endness.mul(0.7)).add(high.mul(0.25)));
  let face = mix(grain.color.mul(vec3(1.32, 1.17, 1.02)), silver.mul(vec3(0.96, 1, 1.05)), weathered.mul(0.85));
  const fibres = mx_noise_float(vec3(along.mul(8), across.mul(420), own.mul(2.7)));
  face = face.mul(fibres.mul(0.4).add(1));

  const crack = smoothstep(0.06, 0.008, mx_noise_float(vec3(along.mul(2.7), across.mul(78), own.mul(3.1))).abs())
    .mul(smoothstep(0.02, 0.28, mx_noise_float(vec3(along.mul(1.4), across.mul(17), own.add(7))).add(upright.select(float(0.25), float(0)))));
  const middle = own.mul(7.7).sin().mul(0.028);
  const wander = mx_noise_float(vec3(along.mul(34), own, 3)).mul(0.006);
  const width = float(0.0042).mul(smoothstep(0.26, 0, end));
  const split = smoothstep(width, width.mul(0.3), across.sub(middle).sub(wander).abs()).mul(step(0.0008, width));
  const wavering = across.mul(95).add(mx_noise_float(vec3(along.mul(25), own, 8)).mul(0.3));
  const reach = mx_noise_float(vec3(across.mul(55), own, 6)).add(0.2).mul(0.16).max(0.001);
  const checks = smoothstep(0.11, 0.03, mx_noise_float(vec3(wavering, own.mul(5.7), 1)).abs()).mul(smoothstep(reach, reach.mul(0.35), end));
  const dark = crack.mul(0.85).max(split).max(checks.mul(wood.w.lessThan(0.5).select(float(0.9), float(0))));

  const rings = mx_noise_float(vec3(across.mul(160), local.z.mul(310), own)).mul(0.5).add(0.7);
  face = mix(face, silver.mul(0.55).mul(rings), cap);

  const wobble = mx_noise_float(vec3(local.x.mul(90), local.y.mul(34), 11)).mul(0.006);
  let run = float(0);
  let head = float(0);
  const trail = ([u, v], long, wide) => {
    const down = float(v).sub(local.y);
    const spread = down.max(0).mul(0.11).add(wide);
    return smoothstep(spread, spread.mul(0.2), local.x.sub(u).add(wobble).abs()).mul(step(0, down)).mul(smoothstep(long, 0.004, down));
  };
  for (const [u, v] of NAILS) {
    run = run.max(trail([u, v], 0.17, 0.011));
    head = head.max(smoothstep(0.026, 0.01, length(vec2(local.x.sub(u).add(wobble), float(v).sub(local.y).add(wobble)))));
  }
  for (const u of [-CASE.u, CASE.u]) {
    for (const side of [-0.3, -0.12, 0.16, 0.3]) run = run.max(trail([u + side, CASE.v - CASE.high / 2 + 0.01], 0.07 + Math.abs(side) * 0.3, 0.012));
  }
  const nailed = wood.w.lessThan(0.5).select(float(1), float(0));
  const streaky = mx_noise_float(vec3(local.x.mul(260), local.y.mul(24), 2)).mul(0.5).add(0.95);
  face = mix(face, face.mul(vec3(0.42, 0.2, 0.09)).add(vec3(0.012, 0.003, 0)), run.mul(streaky).mul(nailed).clamp(0, 0.95));
  face = mix(face, vec3(0.022, 0.01, 0.004), head.mul(nailed).mul(0.75));

  const speckle = mx_noise_float(vec3(local.x.mul(140), local.y.mul(140), local.z.mul(140)));
  const splashed = smoothstep(0.16, 0.0, local.y.add(speckle.mul(0.05)).add(mx_noise_float(vec3(local.x.mul(9), 1, 4)).mul(0.04)));
  face = mix(face, vec3(...SOIL), splashed.mul(0.8).mul(speckle.mul(0.6).add(0.7).clamp(0, 1)));
  const lichen = smoothstep(0.42, 0.6, mx_noise_float(local.mul(17).add(3)).add(mx_noise_float(local.mul(75)).mul(0.4))).mul(high.mul(0.8).add(0.2));
  face = mix(face, vec3(0.17, 0.19, 0.13).mul(speckle.mul(0.5).add(1)), lichen.mul(0.55));
  face = face.mul(dark.mul(-0.82).add(1));

  const up = vec3(...UP);
  const right = vec3(1, 0, 0);
  const alongWorld = upright.select(up, right);
  const acrossWorld = upright.select(right, up);
  const normal = varying(attribute('normal', 'vec3'))
    .add(acrossWorld.mul(grain.slope.x.mul(1.5).add(fibres.mul(0.16))))
    .add(alongWorld.mul(grain.slope.y.mul(1.2)));

  const made = new MeshStandardNodeMaterial();
  made.colorNode = face;
  made.normalNode = normalize(viewOf(normal));
  made.roughnessNode = float(0.86).add(dark.mul(0.1)).sub(weathered.mul(0.05));
  made.metalnessNode = float(0);
  made.aoNode = grain.ao.mul(dark.mul(-0.5).add(1));
  return made;
}

export function ironMaterial(library) {
  const local = varying(attribute('aLocal', 'vec3'));
  const edge = varying(attribute('aEdge', 'float'));
  const kind = varying(attribute('aKind', 'float'));
  const world = varying(attribute('normal', 'vec3'));
  const bolt = step(0.5, kind).mul(step(kind, 1.5)).add(step(2.5, kind));
  const inside = step(1.5, kind).mul(step(kind, 2.5));

  const metres = vec2(local.x.add(local.z.mul(0.7)), local.y.add(local.z.mul(0.55)));
  const rust = rustAt(library, metres, 0.16);
  const blot = mx_noise_float(local.mul(19)).add(mx_noise_float(local.mul(57).add(5)).mul(0.55)).add(mx_noise_float(local.mul(170)).mul(0.3));
  const low = smoothstep(0.2, 0.08, local.y);
  const eaten = smoothstep(0.34, 0.46, blot.add(edge.mul(0.75)).add(low.mul(0.22)).add(bolt.mul(0.6)));
  const fade = smoothstep(-0.4, 0.6, mx_noise_float(local.mul(7).add(2)));
  let face = mix(vec3(0.011, 0.017, 0.014), vec3(0.045, 0.052, 0.04), fade).mul(mx_noise_float(local.mul(260)).mul(0.25).add(1));
  const halo = smoothstep(0.14, 0.36, blot.add(edge.mul(0.7))).mul(eaten.oneMinus());
  face = mix(face, vec3(0.055, 0.022, 0.007), halo.mul(0.75));
  face = mix(face, rust.color.mul(mx_noise_float(local.mul(90)).mul(0.45).add(1)), eaten);
  const streak = smoothstep(0.25, 0.75, mx_noise_float(vec3(local.x.mul(95), local.y.mul(8), local.z.mul(40))));
  face = mix(face, face.mul(0.6).add(vec3(0.045, 0.018, 0.005)), streak.mul(eaten.oneMinus()).mul(0.55));
  const dust = smoothstep(0.55, 0.95, world.y).mul(mx_noise_float(local.mul(45)).mul(0.35).add(0.55));
  face = mix(face, vec3(0.1, 0.076, 0.048), dust);
  face = mix(face, vec3(0.004, 0.0035, 0.003), inside);

  const normal = world.add(vec3(rust.slope.x, rust.slope.y, 0).mul(eaten.mul(0.9).add(0.12)));
  const made = new MeshStandardNodeMaterial();
  made.colorNode = face;
  made.normalNode = normalize(viewOf(normal));
  made.roughnessNode = mix(mix(float(0.42), float(0.6), fade), rust.rough.mul(0.3).add(0.6), eaten).max(dust.mul(0.95)).max(inside);
  made.metalnessNode = eaten.mul(0.2).add(0.2).mul(dust.oneMinus()).mul(inside.oneMinus());
  return made;
}

// x is the place on the drum's ring of faces, y how far it has come since the last picture, z the number of faces.
export const drums = uniformArray(Array.from({ length: 6 }, () => new Vector4(0, 0, 10, 0)), 'vec4');

export function moundMaterial(library) {
  const normal = varying(attribute('normal', 'vec3'));
  const earth = earthAt(library, positionWorld, normalize(normal), vec3(1, 0, 1));
  const gritty = vec3(mx_noise_float(positionWorld.mul(260)), mx_noise_float(positionWorld.mul(260).add(3.1)), mx_noise_float(positionWorld.mul(260).add(7.3))).mul(1.1);
  const made = new MeshStandardNodeMaterial();
  made.colorNode = earth.color.mul(vec3(1.05, 0.9, 0.72)).mul(mx_noise_float(positionWorld.mul(170)).mul(0.25).add(1));
  made.normalNode = normalize(viewOf(normalize(normal).add(earth.bump.mul(0.8)).add(gritty.mul(0.3))));
  made.roughnessNode = float(0.98);
  made.metalnessNode = float(0);
  made.envMapIntensity = 0.6;
  return made;
}

export function drumMaterial(signs) {
  const drum = varying(attribute('aDrum', 'vec3'));
  const state = drums.element(int(drum.z.add(0.5)));
  const turn = drum.y.div(DRUM.radius);
  const before = turn.sub(state.y.mul(DRUM.step / DRUM.radius));
  const position = positionGeometry;
  const past = position
    .add(vec3(...UP).mul(before.sin().sub(turn.sin()).mul(DRUM.radius)))
    .add(vec3(...OUT).mul(before.cos().sub(turn.cos()).mul(DRUM.radius)));

  const place = state.x.sub(drum.y.div(DRUM.step));
  const nearest = place.add(0.5).floor();
  const face = nearest.mod(state.z);
  const x = drum.x;
  const y = drum.y.sub(state.x.sub(nearest).mul(DRUM.step));
  const at = vec2(x, y).div(DRUM.face * SPAN).add(0.5);
  // Taken from the drum's own lengths, because at the seam between two faces the coordinate jumps.
  const spread = vec2(dFdx(drum.x), dFdx(drum.y)).div(DRUM.face * SPAN);
  const spreadDown = vec2(dFdy(drum.x), dFdy(drum.y)).div(DRUM.face * SPAN);
  const sample = texture(signs, at).depth(int(face.add(0.5).min(MINUS))).grad(spread, spreadDown);
  const chips = mx_noise_float(vec3(x.mul(150), y.mul(150), face.mul(3.1))).add(mx_noise_float(vec3(x.mul(480), y.mul(480), face)).mul(0.6));
  const d = sample.r.sub(0.5).mul(2 * REACH * DRUM.face).add(chips.sub(0.25).max(0).mul(0.0065));
  const soft = fwidth(drum.y).mul(0.7).max(0.0002);
  const ink = smoothstep(soft.negate(), soft, d).oneMinus();

  const grime = mx_noise_float(vec3(x.mul(24), y.mul(24).add(face.mul(7)), drum.z.mul(5))).add(mx_noise_float(vec3(x.mul(70), y.mul(70).add(face), drum.z)).mul(0.6));
  const yellowed = smoothstep(-0.4, 0.6, grime);
  const crazed = smoothstep(0.07, 0.0, mx_noise_float(vec3(x.mul(95), y.mul(95), face.add(3))).abs())
    .mul(smoothstep(-0.1, 0.4, mx_noise_float(vec3(x.mul(18), y.mul(18), face.add(9)))));
  const freckled = smoothstep(0.5, 0.68, mx_noise_float(vec3(x.mul(230), y.mul(230), face.add(5)))).mul(smoothstep(-0.2, 0.5, mx_noise_float(vec3(x.mul(29), y.mul(29), face))));
  const onDrumSurface = drum.y.sub(state.x.mul(DRUM.step));
  const scratched = smoothstep(0.5, 0.75, mx_noise_float(vec3(x.mul(760), onDrumSurface.mul(16), drum.z)));
  let numeral = mix(vec3(0.43, 0.39, 0.29), vec3(0.3, 0.23, 0.12), yellowed);
  numeral = mix(numeral, vec3(0.14, 0.11, 0.07), crazed.mul(0.75));
  numeral = mix(numeral, vec3(0.1, 0.04, 0.012), freckled.mul(0.85));
  let paint = mix(vec3(0.0045, 0.0045, 0.0042).add(vec3(0.02, 0.008, 0.002).mul(freckled)), numeral, ink);
  paint = mix(paint, vec3(0.055, 0.045, 0.03), scratched.mul(0.6));
  const dusty = smoothstep(-0.045, -0.14, drum.y.add(grime.mul(0.018))).add(mx_noise_float(vec3(x.mul(180), drum.y.mul(180), drum.z)).sub(0.45).max(0));
  paint = mix(paint, vec3(0.085, 0.06, 0.035), dusty.clamp(0, 1).mul(0.6));

  // Physical for its mirror share: matt black in this sun comes out grey with the whole of it.
  const made = new MeshPhysicalNodeMaterial();
  made.positionNode = position;
  made.colorNode = paint;
  made.roughnessNode = float(0.62).add(dusty.clamp(0, 1).mul(0.3)).sub(scratched.mul(0.15));
  made.specularIntensityNode = mix(float(0.22), float(0.6), ink).add(scratched.mul(0.4));
  made.metalnessNode = float(0);
  const normal = normalize(viewOf(varying(attribute('normal', 'vec3'))));
  made.normalNode = normal;
  // Darker towards the edges of the window, where the case takes away the sky.
  made.aoNode = smoothstep(0.17, 0.08, drum.y.abs()).mul(0.8).add(0.2).mul(smoothstep(0.094, 0.07, drum.x.abs()).mul(0.45).add(0.55));
  made.mrtNode = marked(position, past, normal, float(1));
  return made;
}
