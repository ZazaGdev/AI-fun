import { clamp } from '../field/noise.js';

export const SHAKES_FOR = 0.5;
export const SHOVE = 0.035;
export const TURN = (0.4 * Math.PI) / 180;
// Waves a second of the three ways it moves, apart from each other so that it does not go round in a circle.
export const WAVES = [7.1, 8.4, 6.3];
const LATER = 0.55;

function partOf(blasts, i, now, target) {
  const blast = blasts[i];
  const age = now - blast.at;
  if (age <= 0 || age >= SHAKES_FOR - 1e-6) return null;
  const fade = (1 - age / SHAKES_FOR) ** 2;
  const weight = i === 0 ? 1 : (LATER * blast.strength) / (1 + 0.35 * Math.hypot(blast.x - target.x, blast.z - target.z));
  return WAVES.map((waves, axis) => Math.sin(age * waves * 2 * Math.PI) * fade * weight * ((blast.square + axis) % 2 ? -1 : 1));
}

// farShare is the eye's distance over its distance in the usual view: the shove shrinks with it, so that it is not
// larger on the screen when the eye is close, and the turn shrinks with the zoom.
export function shakeAt(blasts, now, { target, zoom, farShare }) {
  let sum = null;
  for (let i = 0; i < blasts.length; i++) {
    const part = partOf(blasts, i, now, target);
    if (part) sum = part.map((value, axis) => value + (sum?.[axis] ?? 0));
  }
  if (!sum) return null;
  const [x, y, z] = sum.map((value) => clamp(value, -1, 1));
  const shove = SHOVE * clamp(farShare, 0.1, 1);
  const turn = TURN * (1 - 0.7 * zoom);
  return { right: x * shove * 0.8, up: y * shove * 0.6, roll: z * turn * 0.8, pitch: y * turn * 0.6 };
}

// Put back at once, because the mouse must be worked out with the camera at rest.
export function drawShaken(camera, shake, draw) {
  if (!shake) return draw();
  const position = camera.position.clone();
  const quaternion = camera.quaternion.clone();
  camera.translateX(shake.right);
  camera.translateY(shake.up);
  camera.rotateZ(shake.roll);
  camera.rotateX(shake.pitch);
  camera.updateMatrixWorld();
  draw();
  camera.position.copy(position);
  camera.quaternion.copy(quaternion);
  camera.updateMatrixWorld();
}
