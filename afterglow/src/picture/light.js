import { Color, DirectionalLight, HemisphereLight, Matrix4, Vector3 } from 'three';

const ELEVATION = (24 * Math.PI) / 180;
// From the south west: west is -x and south is +z.
export const SUN = new Vector3(-Math.cos(ELEVATION) * Math.SQRT1_2, Math.sin(ELEVATION), Math.cos(ELEVATION) * Math.SQRT1_2);

export const SUN_COLOUR = new Color('#ffeccc');
export const SUN_POWER = 4.25;
const SKY = '#bdd5fa';
const BOUNCE = '#e2d8c9';
const SKY_POWER = 2.55;
// What the sunny floor throws back. It comes from below and from the side away from the sun, so that it reaches the walls in
// shade and nothing the sun or the sky already lights from above: the sunny parts stay as they were.
const THROWN = '#d4def0';
const THROWN_POWER = 1.1;
const THROWN_FROM = new Vector3(-SUN.x, -SUN.y * 1.4, -SUN.z).normalize();

// What the shadow map has to hold: the platform, the track and the roof over both.
const HELD = { min: [-15.5, -1.2, -8], max: [15.5, 4.8, 4.6] };

// Fitted once and never moved, so that shadow edges cannot swim.
function fit(sun) {
  const centre = new Vector3(0, 1.5, -1.5);
  sun.position.copy(SUN).multiplyScalar(40).add(centre);
  sun.target.position.copy(centre);
  sun.target.updateMatrixWorld();
  const view = new Matrix4().lookAt(sun.position, centre, new Vector3(0, 1, 0)).setPosition(sun.position).invert();
  const least = new Vector3(Infinity, Infinity, Infinity);
  const most = new Vector3(-Infinity, -Infinity, -Infinity);
  const corner = new Vector3();
  for (let i = 0; i < 8; i++) {
    corner.set((i & 1 ? HELD.max : HELD.min)[0], (i & 2 ? HELD.max : HELD.min)[1], (i & 4 ? HELD.max : HELD.min)[2]).applyMatrix4(view);
    least.min(corner);
    most.max(corner);
  }
  const camera = sun.shadow.camera;
  camera.left = least.x;
  camera.right = most.x;
  camera.bottom = least.y;
  camera.top = most.y;
  camera.near = Math.max(0.5, -most.z - 8);
  camera.far = -least.z + 2;
  camera.updateProjectionMatrix();
}

export function createLights() {
  const sun = new DirectionalLight(SUN_COLOUR, SUN_POWER);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.00015;
  sun.shadow.normalBias = 0.022;
  sun.shadow.radius = 2.2;
  fit(sun);
  const sky = new HemisphereLight(SKY, BOUNCE, SKY_POWER);
  const thrown = new DirectionalLight(THROWN, THROWN_POWER);
  thrown.position.copy(THROWN_FROM);
  return { sun, sky, thrown, all: [sun, sun.target, sky, thrown] };
}
