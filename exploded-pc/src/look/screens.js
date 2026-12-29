import { MeshStandardNodeMaterial } from 'three/webgpu';
import { lights, luminance, mix, texture, uv, vec3 } from 'three/tsl';
import { canvasTexture } from '../build/kit.js';
import { loose } from './materials.js';

const found = Object.values(import.meta.glob('../../private/screen.*', { eager: true, query: '?url', import: 'default' }))[0];

function neutral(pen, size) {
  const c = size / 2;
  pen.fillStyle = '#04060c';
  pen.fillRect(0, 0, size, size);
  for (let k = 0; k < 6; k++) {
    pen.strokeStyle = `hsla(${215 + k * 9}, 95%, ${70 - k * 6}%, ${0.95 - k * 0.11})`;
    pen.lineWidth = size * (0.035 - k * 0.003);
    pen.beginPath();
    pen.arc(c, c, size * (0.14 + k * 0.062), k * 0.9, k * 0.9 + Math.PI * 1.55);
    pen.stroke();
  }
  pen.fillStyle = '#e8eeff';
  pen.beginPath();
  for (const [x, y] of [[0, -0.075], [0.066, 0.04], [-0.066, 0.04]]) pen.lineTo(c + x * size, c + y * size);
  pen.fill();
}

// A plain backdrop, the colour of the corners, goes dark so that only the head stands on the screen, as on the real fans.
function portrait(pen, size, picture) {
  const scale = (size / Math.min(picture.width, picture.height)) * 1.14;
  pen.drawImage(picture, (size - picture.width * scale) / 2, (size - picture.height * scale) / 2, picture.width * scale, picture.height * scale);
  const image = pen.getImageData(0, 0, size, size);
  const { data } = image;
  const corner = [data[0], data[1], data[2]];
  for (let k = 0; k < data.length; k += 4) {
    const away = Math.hypot(data[k] - corner[0], data[k + 1] - corner[1], data[k + 2] - corner[2]);
    const keep = Math.min(1, Math.max(0, (away - 14) / 22));
    for (let c = 0; c < 3; c++) data[k + c] = data[k + c] * keep + [3, 5, 12][c] * (1 - keep);
  }
  pen.putImageData(image, 0, 0);
}

// A panel's backlight is cool: `calm` takes the warmth out of a face, which the real screens show pale and blue-white.
function screenMaterial(map, strength, calm, tint) {
  const material = new MeshStandardNodeMaterial({ color: '#000000', roughness: 0.12, metalness: 0 });
  const shown = texture(map, uv()).rgb;
  material.emissiveNode = mix(shown, vec3(luminance(shown)), calm).mul(vec3(...tint)).mul(strength);
  // Lit by the studio cards alone: the fan's own lamp in front of it would burn a white point into the glass.
  material.lightsNode = lights([]);
  material.aoNode = loose.oneMinus().max(0.05);
  material.userData = { cast: false };
  return material;
}

// The pump's own screen as the real one shows it: the clock and the date over the processor's numbers on white and orange.
function pumpCanvas(pen, w, h) {
  const band = (from, to, colour) => {
    pen.fillStyle = colour;
    pen.fillRect(0, h * from, w, h * (to - from));
  };
  const write = (text, x, y, size, weight = 800) => {
    pen.font = `${weight} ${h * size}px Arial, Helvetica, sans-serif`;
    pen.fillStyle = '#000';
    pen.fillText(text, w * x, h * y);
  };
  band(0, 0.52, '#eef6ee');
  band(0.52, 0.84, '#f38a4e');
  band(0.84, 1, '#dfeee2');
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  write('17:24', 0.5, 0.21, 0.29);
  write('12-28   MON', 0.5, 0.43, 0.11);
  write('CPU', 0.13, 0.6, 0.09);
  write('48°C   38%   4636MHz', 0.5, 0.73, 0.1);
}

export async function createScreens() {
  const size = 512;
  let picture = null;
  if (found) {
    picture = new Image();
    picture.src = found;
    await picture.decode();
  }
  const fan = canvasTexture(size, size, (pen) => (picture ? portrait(pen, size, picture) : neutral(pen, size)));
  const pump = canvasTexture(512, 384, pumpCanvas);
  return { fan: screenMaterial(fan, 2.6, 0.55, [0.82, 0.97, 1.3]), pump: screenMaterial(pump, 0.8, 0, [0.96, 1, 1.04]), own: Boolean(picture) };
}
