import { DataArrayTexture, InstancedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, Quaternion, RGBAFormat, RepeatWrapping, Vector3 } from 'three/webgpu';
import { attribute, cameraViewMatrix, cross, dFdx, dFdy, dot, float, fwidth, int, luminance, mix, mx_noise_float, normalize, positionGeometry, positionView, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { CRUMB } from '../materials/library.js';
import { rings } from '../field/rings.js';
import { SQUARES } from '../field/layout.js';
import { hash } from '../field/noise.js';
import { turned } from '../field/sod-pose.js';
import { soilHeight } from '../field/soil-height.js';
import { earthAt } from '../field/soil.js';
import { clockBefore, marked } from '../picture/frame.js';
import { JERK } from '../play/motion.js';
import { instanced, meshOf, moving, stands } from './instances.js';
import { RISE, mineAt, mineShows } from './mine-pose.js';
import { LEAD, OVER, ROUND, clodGeometry, mineGeometry } from './mine-shape.js';
import { CHIP_REACH, LAYERS, MINE_TEXELS, bakeMineWear } from './mine-wear.js';
import { rustAt } from './plates.js';

const CLODS = 46;
const PAINT = [0.007, 0.015, 0.009];
const FADED = [0.022, 0.031, 0.017];
const DUST = [0.115, 0.084, 0.05];
const DRIED = [0.135, 0.095, 0.06];
const DAMP = [0.04, 0.027, 0.017];
// The mean brightness of the crumbs' own colour picture, linear.
const CRUMB_MEAN = 0.059;

const viewOf = (world) => cameraViewMatrix.mul(vec4(world, 0)).xyz;

function wearTexture() {
  const made = new DataArrayTexture(bakeMineWear(), ...MINE_TEXELS, LAYERS);
  Object.assign(made, { format: RGBAFormat, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return made;
}

// The bump from a height worked out in the shader, by how it changes from one point of the screen to the next: a ball
// has no two directions its texture could be said to run in everywhere.
function raised(normal, height) {
  const across = dFdx(positionView);
  const down = dFdy(positionView);
  const first = cross(down, normal);
  const second = cross(normal, across);
  const area = dot(across, first);
  const slope = first.mul(dFdx(height)).add(second.mul(dFdy(height))).mul(area.sign());
  return normalize(normal.mul(area.abs()).sub(slope));
}

function mineMaterial(library, wear) {
  const { position, before } = stands(attribute('position', 'vec3'));
  const mine = varying(attribute('aMine', 'vec4'));
  const look = varying(attribute('sLook', 'vec4'));
  const turn = varying(attribute('sTurn', 'vec4'));
  const uv = mine.xy.add(vec2(look.y, 0));
  const lead = mine.z.sub(LEAD).abs().lessThan(0.5).select(float(1), float(0));
  const worn = texture(wear, uv).depth(int(look.x.add(0.5)));
  const local = turned(varying(positionGeometry), turn);
  const high = local.y;
  const up = normalize(turned(varying(attribute('normal', 'vec3')), turn));
  const metres = uv.mul(vec2(ROUND, OVER));
  const grains = mx_noise_float(local.mul(330));
  const clumps = mx_noise_float(local.mul(95).add(4.7));

  const chip = worn.r.sub(0.5).mul(2 * CHIP_REACH).add(mine.w.mul(0.0016)).add(grains.mul(0.0003));
  const soft = fwidth(chip).clamp(0.00012, 0.001);
  const chipped = smoothstep(soft.negate(), soft, chip).mul(lead.oneMinus());
  const core = smoothstep(float(0.0022).sub(soft), float(0.0022).add(soft), chip).mul(lead.oneMinus());
  const primed = smoothstep(-0.0015, -0.0003, chip).mul(chipped.oneMinus()).mul(lead.oneMinus());

  const rust = rustAt(library, metres.add(look.y.mul(3)), 0.09);
  const patchy = worn.a;
  let face = mix(vec3(...PAINT), vec3(...FADED), smoothstep(0.5, 0.85, patchy)).mul(grains.mul(0.16).add(1));
  face = mix(face, vec3(0.06, 0.02, 0.008), primed.mul(0.75));
  face = mix(face, rust.color.mul(1.25), chipped);
  const bright = core.mul(smoothstep(0.1, 0.5, clumps));
  face = mix(face, vec3(0.17, 0.15, 0.125), bright);
  const run = worn.g.mul(chipped.oneMinus());
  face = mix(face, face.mul(0.6).add(vec3(0.075, 0.026, 0.005)), run.mul(0.85));
  const chalk = smoothstep(-0.2, 0.75, mx_noise_float(local.mul(105).add(9)).add(grains.mul(0.25)));
  face = mix(face, mix(vec3(0.075, 0.076, 0.082), vec3(0.092, 0.086, 0.074), chalk).mul(grains.mul(0.12).add(1)), lead);
  const dust = smoothstep(0.45, 1.05, up.y.add(clumps.mul(0.35))).mul(patchy.mul(1.1).add(0.05)).clamp(0, 1).mul(lead.mul(-0.5).add(1));
  face = mix(face, vec3(...DUST).mul(grains.mul(0.6).add(clumps.mul(0.4)).add(1)), dust.mul(0.62));

  const line = float(0.047).add(worn.b.sub(0.5).mul(0.085)).add(clumps.mul(0.009));
  const splash = smoothstep(0.7, 0.8, worn.b.add(grains.mul(0.12))).mul(smoothstep(0.125, 0.06, high));
  const dried = smoothstep(line.add(0.0025), line.sub(0.0025), high).max(splash);
  const crumb = library.layer(CRUMB, metres, 0.11);
  const grit = luminance(crumb.color).div(CRUMB_MEAN).clamp(0.4, 1.8);
  const wet = smoothstep(0.04, 0.022, high.add(clumps.mul(0.008)));
  face = mix(face, mix(vec3(...DRIED), vec3(...DAMP), wet).mul(grit.mul(0.65).add(0.35)), dried);

  let rough = float(0.33).add(patchy.mul(0.16));
  rough = mix(rough, rust.rough.mul(0.3).add(0.6), chipped);
  rough = mix(rough, float(0.34), bright);
  rough = mix(rough, float(0.4).add(chalk.mul(0.22)), lead);
  rough = mix(rough, float(0.82), dust);
  rough = mix(rough, float(0.96), dried);
  const metal = mix(mix(chipped.mul(0.2), float(0.85), bright), chalk.mul(-0.3).add(0.8), lead).mul(dried.oneMinus()).mul(dust.mul(0.7).oneMinus());

  // Wider than a texel: a step as sharp as the chip's colour comes out of the screen's own differences in blocks.
  const height = smoothstep(-0.0011, 0.0011, chip).mul(lead.oneMinus()).mul(-0.0006).add(smoothstep(0.0012, 0.0034, chip).mul(-0.0003))
    .add(dried.mul(grit.mul(0.0014).add(clumps.mul(0.0012))))
    .add(mx_noise_float(local.mul(52)).mul(mix(float(0.0007), float(0.0012), lead)))
    .add(grains.mul(0.00007));

  const made = new MeshStandardNodeMaterial();
  made.positionNode = position;
  made.colorNode = face;
  made.normalNode = raised(normalize(viewOf(up)), height);
  made.roughnessNode = rough;
  made.metalnessNode = metal;
  // Darker towards the soil, which takes the sky's light from below.
  made.aoNode = smoothstep(-0.005, 0.065, high).mul(0.65).add(0.35);
  made.mrtNode = marked(position, before, made.normalNode, float(1));
  return made;
}

function clodMaterial(library) {
  const at = attribute('sClod', 'vec4');
  const turn = attribute('sClodTurn', 'vec4');
  const local = attribute('position', 'vec3').mul(at.w);
  const position = turned(local, turn).add(at.xyz);
  const world = normalize(turned(varying(attribute('normal', 'vec3')), varying(turn)));
  const where = varying(position);
  const earth = earthAt(library, where, world, vec3(0.45, 0, 1));
  const gritty = vec3(mx_noise_float(where.mul(260)), mx_noise_float(where.mul(260).add(3.1)), mx_noise_float(where.mul(260).add(7.3)));
  const made = new MeshStandardNodeMaterial();
  made.positionNode = position;
  // Warmer than the soil's own, because a lump in shade is lit by the blue sky alone and reads as a grey stone.
  made.colorNode = earth.color.mul(mx_noise_float(where.mul(170)).mul(0.4).add(0.9)).mul(vec3(1.22, 0.94, 0.68));
  made.normalNode = normalize(viewOf(world.add(earth.bump.mul(1.4)).add(gritty.mul(0.8))));
  made.roughnessNode = float(0.97);
  made.metalnessNode = float(0);
  made.mrtNode = marked(position, position, made.normalNode, float(1));
  made.envMapIntensity = 0.7;
  return made;
}

function clodsOf(seed, square, centre) {
  return Array.from({ length: CLODS }, (_, k) => {
    const own = (salt) => hash(seed, square * CLODS + k, salt);
    const angle = own(131) * Math.PI * 2;
    const out = own(132) ** 1.7;
    const far = 0.146 + out * 0.11;
    const size = 0.005 + own(133) ** 2 * 0.022 * (1 - out * 0.8);
    const x = centre.x + Math.cos(angle) * far;
    const z = centre.z + Math.sin(angle) * far;
    const turn = new Quaternion(own(134) - 0.5, own(135) * 2 - 1, own(136) - 0.5, 1).normalize();
    return { at: [x, soilHeight(x, z) + size * 0.12 + Math.max(0, 0.17 - far) * 0.3, z, size], turn: turn.toArray() };
  });
}

export function createMines(scene, library) {
  const rows = moving(['sLook']);
  const geometry = instanced(mineGeometry(), rows.attributes);
  const balls = meshOf(geometry, mineMaterial(library, wearTexture()));
  const four = () => new InstancedBufferAttribute(new Float32Array(SQUARES * CLODS * 4), 4);
  const lumps = { sClod: four(), sClodTurn: four() };
  const crumbs = instanced(clodGeometry(), lumps);
  const clods = meshOf(crumbs, clodMaterial(library));
  scene.add(balls, clods);

  const position = new Vector3();
  const quaternion = new Quaternion();
  let written = '';

  function write(slot, seed, square, start, now, before) {
    const { array } = rows.buffer;
    mineAt(seed, square, start, before, position, quaternion);
    array.set([...position.toArray(), 0], rows.at('sAtBefore', slot));
    quaternion.toArray(array, rows.at('sTurnBefore', slot));
    mineAt(seed, square, start, now, position, quaternion);
    array.set([...position.toArray(), 0], rows.at('sAt', slot));
    quaternion.toArray(array, rows.at('sTurn', slot));
    array.set([Math.floor(hash(seed, square, 96) * LAYERS), hash(seed, square, 97), 0, 0], rows.at('sLook', slot));
    rings.array[square].set(position.x, position.z, 1, 0);
    clodsOf(seed, square, position).forEach(({ at, turn }, k) => {
      lumps.sClod.array.set(at, (slot * CLODS + k) * 4);
      lumps.sClodTurn.array.set(turn, (slot * CLODS + k) * 4);
    });
  }

  function show(count) {
    geometry.instanceCount = count;
    crumbs.instanceCount = count * CLODS;
    balls.visible = clods.visible = count > 0;
    rows.buffer.needsUpdate = true;
    for (const attribute of Object.values(lumps)) attribute.needsUpdate = true;
  }

  function update({ board, moves, blasts, now }) {
    const shown = [];
    if (board.state === 'lost') {
      for (const { square, at } of blasts) {
        const move = moves.get(square);
        if (move && now < at && mineShows(move.start, now)) shown.push([square, move.start]);
      }
    }
    const before = clockBefore.value;
    const key = shown.length ? `${board.seed} ${shown.map((mine) => mine.join(':')).join()}` : '';
    // One picture past the end of the rise, so that the last one's speed is nothing again.
    const rising = shown.some(([, start]) => before < start + JERK + RISE + 0.05);
    if (key === written && !rising) return;
    written = key;
    for (const ring of rings.array) ring.set(0, 0, 0, 0);
    shown.forEach(([square, start], slot) => write(slot, board.seed, square, start, now, before));
    show(shown.length);
  }

  return {
    update,
    // Drawn for one picture at loading, because a material's first drawing stops the game for a sixth of a second.
    warm() {
      write(0, 1, 40, -10, 0, 0);
      rings.array[40].set(0, 0, 0, 0);
      show(1);
      written = 'warm';
    },
  };
}
