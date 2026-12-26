import { Color, DataTexture, EquirectangularReflectionMapping, FloatType, LinearFilter, RGBAFormat, RepeatWrapping, Vector3 } from 'three/webgpu';
import { cameraPosition, equirectUV, float, fog, mix, normalWorldGeometry, normalize, positionWorld, smoothstep, texture, uniform, vec3, vec4 } from 'three/tsl';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { SUN_WAY } from '../place/layout.js';

export const SUN_AZIMUTH = Math.atan2(SUN_WAY[1], SUN_WAY[0]);
export const SUN_LIGHT = 11;
export const SUN_COLOR = [1, 0.74, 0.48];
export const AMBIENT = 1.7;
const SUN_CAP = 24;
const GROUND_BOUNCE = [0.16, 0.15, 0.09];

function readSky({ data, width, height }) {
  const light = (k) => data[k] + data[k + 1] + data[k + 2];
  let brightest = 0;
  for (let k = 0; k < data.length; k += 4) if (light(k) > light(brightest)) brightest = k;
  const row = Math.floor(brightest / 4 / width);
  const column = (brightest / 4) % width;
  const elevation = Math.PI / 2 - ((row + 0.5) / height) * Math.PI;
  const shift = Math.round(((SUN_AZIMUTH / (2 * Math.PI) + 1.5) % 1) * width) - column;
  const turned = new Float32Array(data.length);
  const up = [0, 0, 0];
  for (let j = 0; j < height; j++) {
    const angle = Math.PI / 2 - ((j + 0.5) / height) * Math.PI;
    const share = Math.cos(angle) * (Math.PI / height) * ((2 * Math.PI) / width);
    for (let i = 0; i < width; i++) {
      const from = (j * width + i) * 4;
      const to = (j * width + ((i + shift + width * 2) % width)) * 4;
      for (let c = 0; c < 3; c++) {
        const value = Math.min(SUN_CAP, data[from + c]);
        turned[to + c] = value;
        if (angle > 0) up[c] += value * Math.sin(angle) * share;
      }
      turned[to + 3] = 1;
    }
  }
  return { turned, elevation, up };
}

export async function createSky(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`The sky ${url} is missing (${answer.status}): it belongs in public/textures, docs/CREDITS.md names its source.`);
  const loaded = await new HDRLoader().setDataType(FloatType).loadAsync(url);
  const { width, height } = loaded.image;
  const { turned, elevation, up } = readSky(loaded.image);
  const lit = turned.slice();
  const forest = [0.14, 0.16, 0.1];
  for (let j = Math.floor(height * 0.42); j < height; j++) {
    const low = j >= height / 2;
    const blend = low ? Math.min(1, (j - height / 2) / (height * 0.04)) : 0;
    for (let i = 0; i < width; i++) {
      const azimuth = ((i + 0.5) / width - 0.5) * 2 * Math.PI;
      const trees = low ? 0 : Math.max(0, (j / height - 0.42) / 0.08) * (0.6 + 0.4 * Math.sin(azimuth * 7) * Math.sin(azimuth * 13 + 1)) * (Math.cos(azimuth - SUN_AZIMUTH) > 0.85 ? 0 : 1);
      for (let c = 0; c < 3; c++) {
        const k = (j * width + i) * 4 + c;
        const bounce = GROUND_BOUNCE[c] * (up[c] + SUN_COLOR[c] * SUN_LIGHT * Math.sin(elevation) * 0.4) / Math.PI;
        lit[k] = lit[k] * (1 - blend) + blend * bounce;
        lit[k] = lit[k] * (1 - trees) + trees * forest[c];
      }
    }
  }
  const make = (data) => {
    const made = new DataTexture(data, width, height, RGBAFormat, FloatType);
    Object.assign(made, { mapping: EquirectangularReflectionMapping, magFilter: LinearFilter, minFilter: LinearFilter, wrapS: RepeatWrapping, flipY: true, needsUpdate: true });
    return made;
  };
  const picture = make(turned);
  const environment = make(lit);
  const sun = new Vector3(Math.cos(SUN_AZIMUTH) * Math.cos(elevation), Math.sin(elevation), Math.sin(SUN_AZIMUTH) * Math.cos(elevation));
  const haze = uniform(new Color(0.11, 0.17, 0.24));
  // Uniforms, because the evening may not build a shader while playing.
  const tune = {
    haze,
    dusk: uniform(0),
    horizon: uniform(new Color(0, 0, 0)),
    zenith: uniform(new Color(0, 0, 0)),
    glow: uniform(new Color(...SUN_COLOR)),
  };
  const glowColor = vec3(tune.glow);

  const away = positionWorld.sub(cameraPosition).length();
  // Thicker low down, so that the valley fills with blue while the crowns stay clear.
  const low = positionWorld.y.max(-3).mul(-0.11).exp().min(1.5);
  const hazeAmount = float(1).sub(away.sub(7).max(0).div(62).mul(low).pow(1.15).negate().exp()).mul(0.95);

  const direction = normalWorldGeometry.normalize();
  const raised = normalize(vec3(direction.x, direction.y.max(0.004), direction.z));
  const seen = texture(picture, equirectUV(raised), 0).rgb;
  const off = direction.sub(vec3(sun.x, sun.y, sun.z)).length();
  const glow = off.div(-0.05).exp().mul(3).add(off.div(-0.3).exp().mul(0.3));
  // The morning's clouds are kept as light and shade in the evening's colours.
  const cloud = seen.dot(vec3(0.3, 0.6, 0.1)).clamp(0, 1.4).mul(0.55).add(0.65);
  const evening = mix(vec3(tune.horizon), vec3(tune.zenith), smoothstep(0.02, 0.45, direction.y)).mul(cloud);
  const sky = mix(seen.mul(0.7), evening, tune.dusk);
  const background = mix(haze, sky, smoothstep(-0.02, 0.16, direction.y)).add(glowColor.mul(glow));
  const toSun = normalize(positionWorld.sub(cameraPosition)).dot(vec3(sun.x, sun.y, sun.z)).max(0).pow(4);
  // Thinner colour far off, so that the sun's glow does not wash the valley out.
  const near = float(1).sub(smoothstep(20, 90, away).mul(0.75));
  const hazeColor = vec3(haze).add(glowColor.mul(toSun.mul(0.35).mul(near)));

  return {
    environment, sun, elevation, tune, sunColor: new Color(...SUN_COLOR),
    background: vec4(background, 1),
    fog: fog(hazeColor, hazeAmount),
  };
}
