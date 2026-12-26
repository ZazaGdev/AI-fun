// The sun stays where it is in the sky, because shadows, shafts and the hole in the cave are made for it: only
// colours and strengths move, all of them uniforms, so that nothing is built while playing.
import { insideTune, mouthColor, skyTint } from '../place/inside-light.js';
import { mix } from '../place/noise.js';
import { duskTint } from './frame.js';
import { AMBIENT, SUN_COLOR, SUN_LIGHT } from './sky.js';

// Each as morning, dusk, night. Colours are in linear light.
const SKY_LIGHT = {
  sun: [SUN_COLOR, [1, 0.4, 0.15], [0.35, 0.48, 0.9]],
  sunShare: [1, 0.42, 0.08],
  ambient: [1, 0.55, 0.32],
  ambientTint: [[1, 1, 1], [0.95, 0.68, 0.9], [0.38, 0.55, 1]],
  hemiShare: [1, 0.65, 0.45],
  haze: [null, [0.12, 0.062, 0.078], [0.01, 0.017, 0.042]],
  glow: [SUN_COLOR, [0.75, 0.2, 0.06], [0.02, 0.03, 0.07]],
  horizon: [[0, 0, 0], [0.62, 0.21, 0.055], [0.035, 0.055, 0.12]],
  zenith: [[0, 0, 0], [0.05, 0.075, 0.2], [0.005, 0.009, 0.03]],
  shafts: [1, 0.7, 0.08],
  far: [[1, 1, 1], [0.62, 0.34, 0.34], [0.06, 0.09, 0.2]],
  mouth: [[1, 0.9, 0.77], [1, 0.56, 0.36], [0.34, 0.5, 1]],
  warm: [1, 0.65, 0.4],
  lamp: [1, 0.6, 0.45],
  bedSun: [1, 0.12, 0],
  floor: [null, 0.13, 0.13],
  dusk: [0, 1, 1],
};
const HEMI = [null, { sky: [0.24, 0.2, 0.5], ground: [0.14, 0.075, 0.05] }, { sky: [0.12, 0.2, 0.55], ground: [0.05, 0.065, 0.13] }];

// The walk home has a light of its own, set over dusk: in the dusk's red, path and fur are one colour and the green is
// lost. It comes and goes behind shut lids.
const HOMEWARD = {
  sun: [1, 0.68, 0.33],
  sunShare: 0.5,
  ambient: 0.8,
  ambientTint: [0.72, 0.8, 1.15],
  hemiShare: 0.95,
  far: [0.55, 0.45, 0.55],
  mouth: [1, 0.7, 0.48],
  hemi: { sky: [0.2, 0.3, 0.7], ground: [0.09, 0.085, 0.065] },
};

export function createEvening({ sky, scene, sun, lamp, hemisphere, shafts }) {
  const haze = sky.tune.haze.value.toArray();
  const hemi = { sky: hemisphere.color.toArray(), ground: hemisphere.groundColor.toArray(), intensity: hemisphere.intensity };
  const inside = { warm: insideTune.warm.value, lamp: insideTune.lamp.value, sun: insideTune.sun.value };
  const floor = insideTune.floor.value;
  const strength = shafts.strength.value;
  const morning = { ...SKY_LIGHT, haze: [haze, ...SKY_LIGHT.haze.slice(1)], floor: [floor, ...SKY_LIGHT.floor.slice(1)] };
  const hemiAt = [hemi, ...HEMI.slice(1)];

  // What the muzzle, lit apart from the scene, has to be told of it.
  const made = { sky: 1, sun: 1 };

  return {
    light: made,
    set(evening, night, homeward) {
      const of = (key) => {
        if (homeward && key in HOMEWARD) return HOMEWARD[key];
        const [a, b, c] = morning[key];
        const blend = (from, to, t) => (Array.isArray(from) ? from.map((v, i) => mix(v, to[i], t)) : mix(from, to, t));
        return blend(blend(a, b, evening), c, night);
      };
      const sunColor = of('sun');
      made.sun = of('sunShare');
      made.sky = of('ambient');
      sun.color.setRGB(...sunColor);
      sun.intensity = SUN_LIGHT * made.sun;
      lamp.color.setRGB(...sunColor);
      scene.environmentIntensity = AMBIENT * made.sky;
      skyTint.value.fromArray(of('ambientTint'));
      for (const part of ['sky', 'ground']) {
        const [a, b, c] = hemiAt.map((one) => one[part]);
        const colour = a.map((v, i) => mix(mix(v, b[i], evening), c[i], night));
        (part === 'sky' ? hemisphere.color : hemisphere.groundColor).setRGB(...(homeward ? HOMEWARD.hemi[part] : colour));
      }
      hemisphere.intensity = hemi.intensity * of('hemiShare');
      sky.tune.haze.value.setRGB(...of('haze'));
      sky.tune.glow.value.setRGB(...of('glow'));
      sky.tune.horizon.value.setRGB(...of('horizon'));
      sky.tune.zenith.value.setRGB(...of('zenith'));
      sky.tune.dusk.value = of('dusk');
      shafts.color.value.setRGB(...sunColor);
      shafts.strength.value = strength * of('shafts');
      duskTint.value.fromArray(of('far'));
      mouthColor.value.fromArray(of('mouth'));
      insideTune.warm.value = inside.warm * of('warm');
      insideTune.lamp.value = inside.lamp * of('lamp');
      insideTune.sun.value = inside.sun * of('bedSun');
      insideTune.floor.value = of('floor');
    },
  };
}
