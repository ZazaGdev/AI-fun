import { Color, DataTexture, EquirectangularReflectionMapping, FloatType, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace, Texture, Vector3 } from 'three/webgpu';
import { equirectUV, float, mix, normalWorldGeometry, normalize, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import hdrUrl from '../assets/lilienstein_1k.hdr?url';
import horizonUrl from '../assets/lilienstein_horizon.jpg?url';

export const SUN_AZIMUTH = Math.atan2(Math.sin((15 * Math.PI) / 180), -Math.cos((15 * Math.PI) / 180));
export const SUN_COLOR = [1, 0.73, 0.43];
export const SUN_LIGHT = 21;
export const AMBIENT = 1.65;
// Cooler than the panorama's own light, so that the shade stands against a warm sun as it does late in a day.
const SHADE_TINT = [0.87, 0.97, 1.14];
const SUN_CAP = 20;
const GROUND = [0.13, 0.13, 0.065];
const BAND = [-10, 16];
// The panorama's picture is turned on its own, because the side 105 degrees from its sun is a mountain's flank that fills the
// whole view at the closest zoom. Below 6 degrees of elevation nobody can tell where its sun was.
const TURN = 42 / 360;

const luma = (r, g, b) => r * 0.2126 + g * 0.7152 + b * 0.0722;

function readSky({ data, width, height }) {
  const light = (k) => data[k] + data[k + 1] + data[k + 2];
  let brightest = 0;
  for (let k = 0; k < data.length; k += 4) if (light(k) > light(brightest)) brightest = k;
  const row = Math.floor(brightest / 4 / width);
  const found = (brightest / 4) % width;
  const column = found;
  const elevation = Math.PI / 2 - ((row + 0.5) / height) * Math.PI;
  const shift = Math.round(((SUN_AZIMUTH / (2 * Math.PI) + 1.5) % 1) * width) - column;
  const turned = new Float32Array(data.length);
  const up = [0, 0, 0];
  const band = [0, 0, 0];
  let banded = 0;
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
        if (angle > 0.02 && angle < 0.1) band[c] += value;
      }
      if (angle > 0.02 && angle < 0.1) banded++;
      turned[to + 3] = 1;
    }
  }
  return { turned, elevation, up, band: band.map((v) => v / banded), shift: shift / width };
}

async function horizon(url) {
  const answer = await fetch(url);
  const image = await createImageBitmap(await answer.blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none' });
  const canvas = new OffscreenCanvas(512, Math.round((512 * image.height) / image.width));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  // Upside down because the bitmap was flipped for the card: row 0 is the lowest elevation.
  const rowOfDegrees = (degrees) => Math.round(((degrees - BAND[0]) / (BAND[1] - BAND[0])) * canvas.height);
  const sum = [0, 0, 0];
  let count = 0;
  for (let j = rowOfDegrees(1.2); j < rowOfDegrees(5.7); j++) {
    for (let i = 0; i < canvas.width; i++) {
      for (let c = 0; c < 3; c++) sum[c] += (data[(j * canvas.width + i) * 4 + c] / 255) ** 2.2;
      count++;
    }
  }
  const made = new Texture(image);
  Object.assign(made, { colorSpace: SRGBColorSpace, wrapS: RepeatWrapping, flipY: false, anisotropy: 4, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  return { map: made, mean: sum.map((v) => v / count) };
}

export async function createSky() {
  const loaded = await new HDRLoader().setDataType(FloatType).loadAsync(hdrUrl);
  const { width, height } = loaded.image;
  const { turned, elevation, up, band, shift } = readSky(loaded.image);
  const far = await horizon(horizonUrl);
  const sun = new Vector3(Math.cos(SUN_AZIMUTH) * Math.cos(elevation), Math.sin(elevation), Math.sin(SUN_AZIMUTH) * Math.cos(elevation));

  const lit = turned.map((value, k) => (k % 4 === 3 ? value : value * SHADE_TINT[k % 4]));
  for (let j = Math.floor(height / 2); j < height; j++) {
    const blend = Math.min(1, (j - height / 2) / (height * 0.03));
    for (let i = 0; i < width; i++) {
      for (let c = 0; c < 3; c++) {
        const k = (j * width + i) * 4 + c;
        const bounce = (GROUND[c] * (up[c] + SUN_COLOR[c] * SUN_LIGHT * sun.y * 0.55)) / Math.PI;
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

  const match = uniform(new Vector3(...band.map((v, c) => v / Math.max(0.02, far.mean[c]))));
  const gain = luma(...band) / Math.max(0.02, luma(...far.mean));
  const tint = uniform(new Vector3(1.2, 1.18, 1.12));
  match.value.lerp(new Vector3(gain, gain, gain), 0.6);

  const skyAt = (direction, blur = float(0)) => {
    const around = direction.z.atan(direction.x).div(2 * Math.PI).add(0.5);
    const u = around.sub(shift + TURN);
    const degrees = direction.y.asin().mul(180 / Math.PI);
    const v = degrees.sub(BAND[0]).div(BAND[1] - BAND[0]);
    const near = texture(far.map, vec2(u, v.clamp(0.002, 0.998))).bias(blur).rgb.mul(match).mul(tint);
    const raised = normalize(vec3(direction.x, direction.y.max(0.02), direction.z));
    const high = texture(picture, equirectUV(raised), 0).rgb;
    return mix(near, high, smoothstep(BAND[1] - 3, BAND[1], degrees));
  };

  return {
    environment, sun, elevation, skyAt,
    sunColor: new Color(...SUN_COLOR),
    background: vec4(skyAt(normalWorldGeometry.normalize()), 1),
  };
}
