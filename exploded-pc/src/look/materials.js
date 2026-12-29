import { AdditiveBlending, Color, DoubleSide, MeshBasicNodeMaterial, MeshLambertNodeMaterial,MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { attribute, color, float, lights, mix, mx_noise_float, normalView, positionGeometry, positionViewDirection, reflectVector, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { holeTexture } from '../build/kit.js';
import { createBoardFace } from './boardface.js';
import { createLabels } from './labels.js';

export const BLUE = [0.006, 0.028, 1];

// How far the PC is out of its case, 0 to 1. The stronger studio of the opened state mirrors in smooth things as solid white.
export const loose = uniform(0);

// Small things cast no shadow: it would cost a draw each and never be seen.
const SMALL = { cast: false };

// As uniforms, so that looks which differ only in their numbers share one shader.
const three = (values) => uniform(new Vector3(...values));

// A little unevenness in the lacquer: a perfectly even black reads as plastic toy.
const grain = (rough, spread, size = 0.8) => float(rough).add(mx_noise_float(positionGeometry.mul(size)).mul(spread));

// Not materials of their own: kit.js writes these onto the points and draws them all with `painted`.
const coated = (hex, rough, metal, more = {}) => ({ userData: { paint: [hex, rough, metal], ...more } });

function paint() {
  const material = new MeshStandardNodeMaterial();
  const surface = attribute('surface', 'vec2');
  material.colorNode = attribute('paint', 'vec3');
  // Duller in the air, or a flat face mirrors one of the studio's strips as a white bar.
  material.roughnessNode = surface.x.add(mx_noise_float(positionGeometry.mul(0.8)).mul(0.05)).add(loose.mul(0.14));
  material.metalnessNode = surface.y;
  return material;
}

// Braided sleeving: two sets of strands crossing. uv.x runs along the run in mm, uv.y once round it.
function sleeve() {
  const material = new MeshStandardNodeMaterial({ metalness: 0.1 });
  const strand = (way) => uv().x.mul(2.1).add(uv().y.mul(Math.PI * 2 * 9).mul(way)).sin();
  const weave = strand(1).mul(strand(-1));
  material.colorNode = vec3(0.013, 0.0133, 0.0148).mul(weave.mul(0.7).add(1));
  material.roughnessNode = float(0.56).sub(weave.mul(0.16));
  return material;
}

// A ground pattern that breaks light into colours, as the plate's engraving does on the real card.
function iridescent() {
  const material = new MeshStandardNodeMaterial({ metalness: 0.9, roughness: 0.24 });
  const hue = positionGeometry.x.mul(0.075).add(positionGeometry.z.mul(0.05));
  const colour = vec3(hue, hue.add(2.1), hue.add(4.2)).cos().mul(0.5).add(0.5);
  material.colorNode = colour.mul(0.6).add(0.35);
  material.emissiveNode = colour.mul(0.07);
  material.userData = { cast: false };
  return material;
}

function brushed(hex, rough, stretch, more = {}) {
  const material = new MeshStandardNodeMaterial({ color: hex, metalness: 0.9 });
  const streak = mx_noise_float(positionGeometry.mul(three(stretch)));
  material.roughnessNode = uniform(rough).add(streak.mul(0.12));
  material.colorNode = three(new Color(hex).toArray()).mul(streak.mul(0.22).add(1));
  material.userData = more;
  return material;
}

// The core of a lit line is paler and brighter than its sides, as a diffuser over small lamps is.
function line(colour, pale, strength, core) {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide });
  const middle = uv().y.mul(2).sub(1).pow(2).oneMinus().max(0);
  material.colorNode = mix(three(colour).mul(uniform(strength)), three(pale).mul(uniform(core)), middle.pow(4));
  material.userData = { cast: false, receive: false };
  return material;
}

function glow(colour, strength, more = {}) {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide, ...more });
  material.colorNode = three(colour).mul(uniform(strength));
  material.userData = { cast: false, receive: false };
  return material;
}

// In the air a plain dark disc has nothing behind it to stand out from, so the blades come up a shade.
function blade() {
  const material = new MeshLambertNodeMaterial({ side: DoubleSide });
  material.colorNode = mix(color('#131417'), color('#3b3d46'), loose);
  return material;
}

// Real holes where the eye is near, see holeTexture for the far.
function holed(hex, rough, map) {
  const material = new MeshStandardNodeMaterial({ metalness: 0.45, roughness: rough, side: DoubleSide });
  const sample = texture(map, uv().mul(uniform(map.repeat)));
  material.colorNode = three(new Color(hex).toArray()).mul(sample.r);
  material.opacityNode = sample.a;
  material.alphaTest = 0.45;
  return material;
}

// Reflections are added and the tint is a pass of its own, so that the glass stays clear while it mirrors sharply.
function still(material) {
  // Lit by the cards alone: a lamp without a size leaves a burning point on a pane this smooth.
  material.lightsNode = lights([]);
  material.userData = { cast: false, receive: false };
  return material;
}

// One broad soft strip of reflected studio, on the glass alone: in the room's cards it would light everything else too.
function sheen(material, strength) {
  // A pane taken out is passed nearly edge on, where it would mirror a whole card of light.
  const facing = smoothstep(0.1, 0.6, normalView.dot(positionViewDirection).abs());
  material.opacityNode = mix(float(1), facing, loose);
  const across = reflectVector.x.add(reflectVector.y.mul(0.7));
  const strip = (at, wide) => across.sub(at).div(wide).pow(2).negate().exp();
  material.emissiveNode = vec3(0.45, 0.58, 1).mul(strip(-0.13, 0.085).add(strip(-0.86, 0.11)).mul(strength));
  return material;
}

export function createMaterials() {
  const round = 3;
  const tall = round * Math.sqrt(3);
  const punched = holeTexture(round, tall, (x, y) => [[0, 0], [round, 0], [0, tall], [round, tall], [round / 2, tall / 2]].some(([a, b]) => Math.hypot(x - a, y - b) < 1.05));
  const slotted = holeTexture(3.2, 6.4, (x, y) => Math.hypot(Math.max(0, Math.abs(y - 3.2) - 1.9), x - 1.6) < 0.85);

  const glassEdge = still(new MeshStandardNodeMaterial({ color: '#0a1016', metalness: 0.9, roughness: 0.08, envMapIntensity: 2.4 }));
  glassEdge.emissiveNode = vec3(0.018, 0.024, 0.045);
  // A pane taken out stands alone, where the strip's reflection can fill all of it and turn it white.
  const glare = uniform(0.11);

  return {
    glare,
    steel: coated('#3a3b3f', 0.56, 0.5),
    matte: coated('#1d1e21', 0.72, 0.15),
    plastic: coated('#18191c', 0.42, 0.1),
    gloss: coated('#0a0a0b', 0.3, 0.2, SMALL),
    // Without a glint: the real blades read as plain dark discs even right under their own lamp.
    blade: blade(),
    rubber: coated('#070708', 0.8, 0),
    pillar: brushed('#46494f', 0.34, [2.2, 0.01, 2.2]),
    alloy: brushed('#404247', 0.36, [0.012, 2.4, 2.4]),
    heatsink: brushed('#2b2c30', 0.36, [0.02, 2.2, 2.2]),
    nickel: brushed('#97989b', 0.3, [0.02, 2, 2], SMALL),
    lid: coated('#9a9da5', 0.42, 0.85, SMALL),
    bracket: coated('#565a63', 0.52, 0.8, SMALL),
    screw: coated('#4c4d52', 0.34, 1, SMALL),
    painted: paint(),
    sleeve: sleeve(),
    iridescent: iridescent(),
    copper: coated('#b97a4c', 0.3, 1),
    plated: coated('#aaa7a0', 0.27, 1),
    cardPlate: coated('#47494f', 0.62, 0.45),
    castAlu: coated('#85888d', 0.52, 0.85),
    satin: coated('#515459', 0.4, 0.85),
    fin: coated('#9a9da3', 0.44, 0.5),
    cardBlade: coated('#24262b', 0.4, 0.15),
    radFin: coated('#2a2b2f', 0.46, 0.75),
    paper: coated('#5e5f5c', 0.8, 0),
    greenBoard: coated('#0c1a12', 0.38, 0.15),
    pad: coated('#878c94', 0.82, 0),
    redLine: line([1, 0.015, 0.1], [1, 0.22, 0.34], 2.4, 4.2),
    pinkBar: glow([1, 0.07, 0.25], 2.4),
    slot: coated('#040405', 0.7, 0.2, SMALL),
    port: coated('#8f939c', 0.3, 1, SMALL),
    tongue: coated('#15161a', 0.5, 0, SMALL),
    gold: coated('#c89b4c', 0.34, 1, SMALL),
    choke: coated('#2e2f32', 0.55, 0.5),
    pcb: coated('#0a0b0c', 0.5, 0.2),
    cpuBoard: coated('#153021', 0.4, 0.1, SMALL),
    standin: coated('#090a0e', 0.62, 0.45),
    mesh: holed('#383c48', 0.42, punched),
    vent: holed('#1d1f26', 0.5, slotted),
    edge: glow([0.075, 0.095, 0.155], 1),
    blueLine: line(BLUE, [0.04, 0.14, 1], 3.2, 6.5),
    blueDim: line(BLUE, [0.02, 0.08, 1], 0.8, 1.3),
    diffuser: glow(BLUE, 0.24),
    whiteLine: line([0.62, 0.72, 1], [1, 1, 1], 2.2, 4.5),
    whiteDot: glow([0.85, 0.9, 1], 2.4),
    whiteBar: glow([0.74, 0.82, 1], 2.2),
    eye: glow([0.88, 0.93, 1], 2.8),
    boardFace: createBoardFace(),
    label: createLabels().material,
    tint: still(new MeshBasicNodeMaterial({ color: '#010207', transparent: true, opacity: 0.14, depthWrite: false })),
    mirror: sheen(still(new MeshPhysicalNodeMaterial({ color: '#000000', roughness: 0.02, metalness: 0, ior: 1.6, transparent: true, blending: AdditiveBlending, depthWrite: false })), glare),
    glassEdge,
  };
}
