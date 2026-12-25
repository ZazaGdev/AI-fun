import { Color, DataTexture, EquirectangularReflectionMapping, FloatType, LinearFilter, RGBAFormat, RepeatWrapping, Vector3 } from 'three/webgpu';
import { cameraPosition, equirectUV, float, fog, mix, normalWorldGeometry, normalize, positionWorld, smoothstep, texture, uniform, vec3, vec4 } from 'three/tsl';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

export const SUN_AZIMUTH = Math.PI - 0.3;
export const SUN_LIGHT = 11;
export const SUN_COLOR = [1, 0.62, 0.36];
export const AMBIENT = 1.2;
const SUN_CAP = 24;
const GROUND_BOUNCE = [0.3, 0.24, 0.18];

function readSky({ data, width, height }) {
  const light = (k) => data[k] + data[k + 1] + data[k + 2];
  let brightest = 0;
  for (let k = 0; k < data.length; k += 4) if (light(k) > light(brightest)) brightest = k;
  const row = Math.floor(brightest / 4 / width);
  const column = (brightest / 4) % width;
  const elevation = Math.PI / 2 - ((row + 0.5) / height) * Math.PI;
  const shift = Math.round(((SUN_AZIMUTH / (2 * Math.PI) + 0.5) % 1) * width) - column;
  const turned = new Float32Array(data.length);
  const up = [0, 0, 0];
  const rim = [0, 0, 0];
  let rimCount = 0;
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
      // Without the part round the sun, because its glare would turn the haze of the whole town white.
      const azimuth = (((i + shift + width * 2) % width) / width - 0.5) * 2 * Math.PI;
      if (angle > 0.01 && angle < 0.07 && Math.cos(azimuth - SUN_AZIMUTH) < 0.6) {
        for (let c = 0; c < 3; c++) rim[c] += Math.min(SUN_CAP, data[from + c]);
        rimCount++;
      }
      turned[to + 3] = 1;
    }
  }
  return { turned, elevation, up, rim: rim.map((v) => v / rimCount) };
}

export async function createSky(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`The sky ${url} is missing (${answer.status}): it belongs in public/textures, docs/CREDITS.md names its source.`);
  const loaded = await new HDRLoader().setDataType(FloatType).loadAsync(url);
  const { width, height } = loaded.image;
  const { turned, elevation, up, rim } = readSky(loaded.image);
  const lit = turned.slice();
  const bright = (up[0] + up[1] + up[2]) / 3;
  for (let j = Math.floor(height / 2); j < height; j++) {
    const blend = Math.min(1, (j - height / 2) / (height * 0.04));
    for (let i = 0; i < width; i++) {
      for (let c = 0; c < 3; c++) {
        const k = (j * width + i) * 4 + c;
        const bounce = GROUND_BOUNCE[c] * (up[c] + SUN_COLOR[c] * SUN_LIGHT * Math.sin(elevation) * 0.4) / Math.PI;
        lit[k] = lit[k] * (1 - blend) + blend * bounce;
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
  const haze = uniform(new Color(...rim).multiplyScalar(0.7));

  const skyAt = (direction) => {
    const raised = normalize(vec3(direction.x, direction.y.max(0.004), direction.z));
    const seen = texture(picture, equirectUV(raised), 0).rgb;
    return mix(haze, seen, smoothstep(-0.005, 0.11, direction.y));
  };
  const limit = Math.max(rim[0], rim[1], rim[2]) * 4;
  const softer = (seen) => seen.div(seen.dot(vec3(0.3, 0.59, 0.11)).div(limit).pow(2).mul(0.25).add(1).sqrt());
  const away = positionWorld.sub(cameraPosition).length();
  const hazeAmount = float(1).sub(away.div(3600).pow(1.25).negate().exp()).mul(0.94);

  return {
    environment, sun, elevation, sunLight: SUN_LIGHT, skyLight: bright, sunColor: new Color(...SUN_COLOR), haze, rim, up, skyAt, hazeAmount,
    background: vec4(softer(skyAt(normalWorldGeometry.normalize())), 1),
    fog: fog(haze, hazeAmount),
  };
}
