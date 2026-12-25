import { Color, DataArrayTexture, InstancedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, Quaternion, RedFormat, RGBAFormat, Vector3 } from 'three/webgpu';
import { instanced, meshOf, moving, stands } from './instances.js';
import { attribute, cameraViewMatrix, float, fwidth, int, mix, mx_noise_float, normalize, positionGeometry, smoothstep, texture, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { RUST } from '../materials/library.js';
import { SQUARES } from '../field/layout.js';
import { hash } from '../field/noise.js';
import { turned } from '../field/sod-pose.js';
import { earthAt } from '../field/soil.js';
import { clockBefore, clockNow, marked } from '../picture/frame.js';
import { REACH, SIGNS, SPAN, TEXELS, bakeSigns } from './numerals.js';
import { BACK, EDGE, footGeometry, plateGeometry, stakeGeometry } from './plate-shape.js';
import { leanPlate, plateBlown } from '../blast/lean.js';
import { twinned } from '../blast/twin.js';
import { DROP, PLATE_OUT, PLATE_UP, SIGN, restingSign, signAt, signLands, signShows } from './sign-pose.js';
import { CHIP_REACH, LEVELS, SCREWS, WEAR_TEXELS, bakeWear } from './wear.js';

// The well-known colours as linear reflectance, dark enough to stand 4.5 to 1 against the white.
const INK = [[0.002, 0.005, 0.06], [0.001, 0.022, 0.004], [0.034, 0.001, 0.001], [0.002, 0.003, 0.028], [0.014, 0.001, 0.0025], [0.001, 0.019, 0.021], [0.003, 0.003, 0.003], [0.013, 0.013, 0.013]];
const WHITE = [0.19, 0.178, 0.145];
const KEPT_CLEAR = 0.008;
const SETTLED = DROP.after + DROP.falls + DROP.trembles + 0.1;
const BLOWN = 1;
const NONE = [];

function arrayTexture(data, size, layers, format) {
  const made = new DataArrayTexture(data, size, size, layers);
  Object.assign(made, { format, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return made;
}

const four = () => new InstancedBufferAttribute(new Float32Array(SQUARES * 4), 4);

const viewOf = (world) => cameraViewMatrix.mul(vec4(world, 0)).xyz;

const worldOf = (vector) => turned(vector, varying(attribute('sTurn', 'vec4')));

function material(position, before, { color, normal, roughness, metalness }) {
  const made = new MeshStandardNodeMaterial();
  made.positionNode = position;
  made.colorNode = color;
  made.normalNode = normalize(viewOf(normal));
  made.roughnessNode = roughness;
  made.metalnessNode = metalness;
  made.mrtNode = marked(position, before, made.normalNode, float(1));
  return made;
}

// Painted steel with rust on it, so only how far its blue falls behind its red is read, as the strength of the rust.
export function rustAt(library, uv, size = 0.11) {
  const layer = library.layer(RUST, uv, size);
  const deep = layer.color.r.sub(layer.color.b).mul(2.2).clamp(0, 1);
  // Blotched at two sizes, because a chip one even brown reads as paint.
  const pitted = mx_noise_float(vec3(uv.mul(190), 3)).add(mx_noise_float(vec3(uv.mul(640), 7)).mul(0.7));
  const color = mix(vec3(0.016, 0.009, 0.006), vec3(0.11, 0.038, 0.01), deep.add(pitted.mul(0.55)).clamp(0, 1)).mul(pitted.mul(0.3).add(1));
  return { color, slope: layer.slope.add(vec2(pitted, pitted.mul(-0.7)).mul(0.35)), rough: layer.rough };
}

function plateMaterial(library, signs, wear, hit) {
  const { position, before } = stands(attribute('position', 'vec3'));
  const plate = varying(attribute('aPlate', 'vec3'));
  const uv = plate.xy;
  const part = plate.z;
  const own = varying(attribute('sLook', 'vec4'));
  const digit = varying(attribute('sAt', 'vec4').w);
  const is = (kind) => part.sub(kind).abs().lessThan(0.5);
  const back = is(BACK).select(float(1), float(0));

  const E = 0.0009;
  const numeral = (shift) => {
    const at = uv.add(shift).div(SIGN.digit * SPAN).add(0.5);
    return texture(signs, at).depth(int(digit.add(0.5))).r.sub(0.5).mul(2 * REACH * SIGN.digit);
  };
  const layer = int(own.x.add(back.mul(5)).add(0.5).mod(LEVELS.length));
  const marksAt = (shift) => {
    const at = uv.add(shift).mul(vec2(back.mul(-2).add(1), 1)).div(SIGN.wide).add(0.5);
    return texture(wear, at).depth(layer);
  };
  const d = numeral(vec2(0, 0));
  const worn = marksAt(vec2(0, 0));
  const clear = mix(smoothstep(KEPT_CLEAR, KEPT_CLEAR + 0.004, d), float(1), back);
  const more = back.mul(0.0012).add(is(EDGE).select(float(0.0014), float(0)));
  const chipOf = (sample, distance) => sample.r.sub(0.5).mul(2 * CHIP_REACH).add(more).min(distance.sub(KEPT_CLEAR).max(back.mul(2).sub(1)));
  const chip = chipOf(worn, d);
  const soft = fwidth(chip).clamp(0.00012, 0.0012);
  const chipped = smoothstep(soft.negate(), soft, chip);
  const bare = smoothstep(float(0.0022).sub(soft), float(0.0022).add(soft), chip);

  const rust = rustAt(library, uv.add(vec2(own.y.mul(3.7), own.y.mul(9.1))));
  const run = worn.b.mul(clear);
  const dirt = worn.g.mul(clear).mul(back.oneMinus().max(0.5));
  const dull = worn.a;
  const edge = fwidth(d).mul(0.75).max(0.00006);
  const ink = smoothstep(edge.negate(), edge, d).oneMinus().mul(back.oneMinus());

  const age = mx_noise_float(vec3(uv.mul(14), own.y.mul(31))).mul(0.5).add(mx_noise_float(vec3(uv.mul(55), own.y.mul(17))).mul(0.25));
  const white = vec3(...WHITE).mul(age.mul(0.14).add(1)).mul(mix(vec3(1), vec3(1.03, 0.98, 0.9), dull));
  const palette = uniformArray(INK.map((c) => new Color().setRGB(...c)), 'color');
  const colour = mix(palette.element(int(digit.sub(0.5).clamp(0, 7))), white, dull.mul(0.08));
  // Rain and dust of many years: a yellowed film, heavier low down, drawn into upright streaks.
  const streaks = mx_noise_float(vec3(uv.x.mul(150).add(mx_noise_float(vec3(uv.mul(31), 9)).mul(1.4)), uv.y.mul(19), own.y.mul(23)));
  const grime = streaks.mul(0.22).add(age.mul(0.75)).add(smoothstep(0.02, -0.144, uv.y).mul(0.4)).add(0.22).clamp(0, 1);
  let face = mix(mix(white, colour, ink), vec3(0.008, 0.008, 0.009), back);
  face = mix(face, face.mul(vec3(0.74, 0.68, 0.53)), grime.mul(back.oneMinus()));
  face = mix(face, face.mul(vec3(0.62, 0.36, 0.17)).add(vec3(0.012, 0.004, 0.001)), run.mul(0.92));
  face = mix(face, vec3(0.011, 0.008, 0.006), chipped);
  face = mix(face, rust.color, bare);
  const grains = mx_noise_float(vec3(uv.mul(520), 4));
  const soilColor = vec3(0.046, 0.031, 0.02).mul(grains.mul(0.8).add(1).max(0.3));
  // Broken up by grains, because an even spot reads as printed.
  const clumps = mx_noise_float(vec3(uv.mul(105), own.y.mul(53)));
  face = mix(face, soilColor, dirt.mul(grains.mul(0.8).add(clumps.mul(1.1)).add(1.05)).clamp(0, 0.97));
  let spat = float(0);
  if (hit) {
    const struck = own.w;
    const way = own.z.div(struck.max(0.001));
    const flung = mx_noise_float(vec3(uv.mul(110), own.y.mul(91))).add(mx_noise_float(vec3(uv.mul(330), own.y.mul(7))).mul(0.7));
    const side = uv.x.mul(way).div(0.15).mul(0.75).sub(uv.y.div(0.15).mul(0.4));
    spat = smoothstep(0.42, 0.56, side.mul(0.45).add(flung.mul(0.75))).mul(struck.mul(1.3).min(1)).mul(clear.mul(0.55).add(0.45));
    const dusted = mix(face, face.mul(vec3(0.72, 0.62, 0.5)), struck.mul(back.oneMinus()));
    face = mix(dusted, soilColor.mul(0.3), spat.mul(0.95));
  }

  let rough = float(0.24).add(dull.mul(0.34)).add(back.mul(0.14)).add(grime.mul(0.16));
  rough = mix(rough, float(0.55), chipped);
  rough = mix(rough, rust.rough.mul(0.3).add(0.62), bare);
  rough = mix(rough, float(0.92), run.mul(0.5));
  rough = mix(rough, float(0.95), hit ? dirt.max(spat) : dirt);
  const metal = bare.mul(0.2);

  // Enamel is glass fired on: the numeral stands a hair proud of the white, and a chip is a step down.
  const height = (shift) => {
    const distance = numeral(shift);
    const proud = smoothstep(-0.0011, 0.0011, distance).oneMinus().mul(0.00028).mul(back.oneMinus());
    const chipped = proud.sub(smoothstep(-0.0005, 0.0007, chipOf(marksAt(shift), distance)).mul(0.00055));
    if (!hit) return chipped;
    const spot = uv.add(shift);
    const way = own.z.sign();
    const dent = (x, y, size) => spot.sub(vec2(way.mul(x), y)).length().div(size).oneMinus().max(0).pow(2);
    const dented = dent(0.085, own.y.sub(0.5).mul(0.16), float(0.045)).add(dent(0.11, own.y.mul(7).fract().sub(0.5).mul(0.2), float(0.028)).mul(0.6)).mul(own.w).mul(0.006);
    return chipped.sub(dented);
  };
  const here = height(vec2(0, 0));
  const slopeU = height(vec2(E, 0)).sub(here).div(E);
  const slopeV = height(vec2(0, E)).sub(here).div(E);
  const flip = back.mul(-2).add(1);
  const normalGeometry = varying(attribute('normal', 'vec3'));
  const up = vec3(PLATE_UP.x, PLATE_UP.y, PLATE_UP.z);
  const out = vec3(PLATE_OUT.x, PLATE_OUT.y, PLATE_OUT.z);
  const wavy = vec2(mx_noise_float(vec3(uv.mul(38), own.y.mul(7))), mx_noise_float(vec3(uv.mul(38), own.y.mul(7).add(5)))).mul(0.014);
  let normal = normalGeometry
    .sub(vec3(1, 0, 0).mul(slopeU.add(wavy.x).add(rust.slope.x.mul(bare).mul(0.9))))
    .sub(up.mul(slopeV.add(wavy.y).add(rust.slope.y.mul(bare).mul(0.9))).mul(flip));

  const screw = is(3);
  const low = uv.y.lessThan(0);
  const centre = vec2(0, low.select(float(SCREWS[1][1]), float(SCREWS[0][1])));
  const angle = own.y.mul(17).add(low.select(float(1.9), float(0)));
  const across = uv.sub(centre).dot(vec2(angle.cos(), angle.sin()));
  const slot = smoothstep(0.0009, 0.0005, across.abs()).mul(smoothstep(0.006, 0.0042, uv.sub(centre).length()));
  const steel = mix(rust.color.mul(0.4), vec3(0.018, 0.014, 0.012), mx_noise_float(vec3(uv.mul(520), 2)).add(0.55).clamp(0, 1)).mul(slot.mul(-0.8).add(1));
  normal = screw.select(normalGeometry.add(vec3(1, 0, 0).mul(rust.slope.x.mul(0.3))).add(out.mul(slot.mul(0.4))), normal);

  return material(position, before, {
    color: screw.select(steel, face),
    normal: worldOf(normal),
    roughness: screw.select(float(0.5), rough),
    metalness: screw.select(float(0.45), metal),
  });
}

function stakeMaterial(library) {
  const { position, before } = stands(attribute('position', 'vec3'));
  const local = varying(positionGeometry);
  const rust = rustAt(library, vec2(local.x.add(local.z), local.y), 0.09);
  const normal = varying(attribute('normal', 'vec3')).add(vec3(rust.slope.x, 0, rust.slope.y).mul(0.7));
  const muddy = smoothstep(0.05, 0.012, local.y.add(mx_noise_float(local.mul(90)).mul(0.016)));
  return material(position, before, {
    color: mix(rust.color.mul(mx_noise_float(local.mul(70)).mul(0.35).add(0.3)), vec3(0.036, 0.025, 0.017), muddy),
    normal: worldOf(normal),
    roughness: rust.rough.mul(0.3).add(0.55),
    metalness: muddy.oneMinus().mul(0.35),
  });
}

function footMaterial(library) {
  const foot = attribute('sFoot', 'vec4');
  const turn = attribute('sFootTurn', 'vec4');
  const jump = attribute('aJump', 'vec4');
  const local = attribute('position', 'vec3');
  const place = (clock) => {
    const gone = clock.sub(foot.w).div(jump.w.mul(0.22).add(0.06)).clamp(0, 1);
    const thrown = vec3(jump.x.mul(gone.sub(1)), jump.y.mul(gone).mul(gone.oneMinus()).mul(4), jump.z.mul(gone.sub(1)));
    return turned(local.add(thrown), turn).add(foot.xyz);
  };
  const position = place(clockNow);
  const world = turned(varying(attribute('normal', 'vec3')), varying(turn));
  const where = varying(turned(local, turn).add(foot.xyz));
  const earth = earthAt(library, where, normalize(world), vec3(1, 0, 1));
  const gritty = vec3(mx_noise_float(where.mul(260)), mx_noise_float(where.mul(260).add(3.1)), mx_noise_float(where.mul(260).add(7.3))).mul(1.1);
  const made = material(position, place(clockBefore), {
    color: earth.color.mul(0.66).mul(mx_noise_float(where.mul(170)).mul(0.45).add(1)),
    normal: normalize(world).add(earth.bump.mul(1.6)).add(gritty),
    roughness: float(0.98),
    metalness: float(0),
  });
  made.envMapIntensity = 0.6;
  return made;
}

export const signTexture = () => arrayTexture(bakeSigns(), TEXELS, SIGNS.length, RedFormat);

export function createPlates(scene, library, signs) {
  const wear = arrayTexture(bakeWear(), WEAR_TEXELS, LEVELS.length, RGBAFormat);
  const rows = moving(['sLook']);
  const resting = { sFoot: four(), sFootTurn: four() };
  const plate = instanced(plateGeometry(), rows.attributes);
  const stake = instanced(stakeGeometry(), rows.attributes);
  const foot = instanced(footGeometry(), resting);
  const meshes = [meshOf(plate, twinned(plateMaterial(library, signs, wear, false), plateMaterial(library, signs, wear, true))),meshOf(stake, stakeMaterial(library)), meshOf(foot, footMaterial(library))];
  scene.add(...meshes);

  const position = new Vector3();
  const quaternion = new Quaternion();
  const written = new Array(SQUARES).fill(null);
  let dirty = true;
  // Set by the check of the numbers, to stand any numeral on any square.
  let forced = null;

  const show = (count, feet) => {
    plate.instanceCount = stake.instanceCount = count;
    foot.instanceCount = feet;
    meshes[0].visible = meshes[1].visible = count > 0;
    meshes[2].visible = feet > 0;
  };

  function write(slot, seed, square, digit, start, now, before, blasts) {
    const { array } = rows.buffer;
    const blown = plateBlown(seed, square, blasts);
    signAt(seed, square, start, now, position, quaternion);
    leanPlate(blown, now, quaternion);
    array.set([position.x, position.y, position.z, digit], rows.at('sAt', slot));
    quaternion.toArray(array, rows.at('sTurn', slot));
    signAt(seed, square, start, before, position, quaternion);
    leanPlate(blown, before, quaternion);
    array.set([position.x, position.y, position.z, digit], rows.at('sAtBefore', slot));
    quaternion.toArray(array, rows.at('sTurnBefore', slot));
    const [way, dirt] = blown && now > blown.at ? blown.dirt : [0, 0];
    array.set([Math.floor(hash(seed, square, 66) * LEVELS.length), hash(seed, square, 67), way, dirt], rows.at('sLook', slot));
  }

  const upload = () => {
    rows.buffer.needsUpdate = true;
    for (const attribute of Object.values(resting)) attribute.needsUpdate = true;
  };

  let seen = null;

  function update({ board, moves, blasts = [], now }) {
    const before = clockBefore.value;
    const wanted = [];
    let changed = dirty || blasts !== seen || blasts.some((blast) => now >= blast.at && before < blast.at + BLOWN);
    seen = blasts;
    for (let square = 0; square < SQUARES; square++) {
      let shown = null;
      if (forced?.[square] !== undefined) shown = { digit: forced[square], start: -10 };
      else {
        const number = board.numberAt(square);
        const move = moves.get(square);
        if (number > 0 && move && signShows(move.start, now)) shown = { digit: number, start: move.start };
      }
      const key = shown ? `${board.seed} ${shown.digit} ${shown.start}` : null;
      if (key !== written[square] || (shown && now - shown.start < SETTLED)) changed = true;
      written[square] = key;
      if (shown) wanted.push({ square, ...shown });
    }
    if (!changed) return;
    dirty = false;
    let feet = 0;
    wanted.forEach(({ square, digit, start }, slot) => {
      write(slot, board.seed, square, digit, start, now, before, blasts);
      if (now < signLands(start)) return;
      restingSign(board.seed, square, position, quaternion);
      resting.sFoot.array.set([position.x, position.y, position.z, signLands(start)], feet * 4);
      quaternion.toArray(resting.sFootTurn.array, feet * 4);
      feet++;
    });
    upload();
    show(wanted.length, feet);
  }

  return {
    update,
    // Drawn for one picture at loading, because a material's first drawing stops the game for a sixth of a second.
    warm() {
      for (let slot = 0; slot < 8; slot++) write(slot, 1, 20 + slot, slot + 1, -10, 0, 0, NONE);
      resting.sFoot.array.set([0, -0.1, 0, -10]);
      resting.sFootTurn.array.set([0, 0, 0, 1]);
      upload();
      show(8, 1);
      dirty = true;
    },
    force(numbers) {
      forced = numbers;
      dirty = true;
    },
  };
}
