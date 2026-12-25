import { HemisphereLight, SpotLight, Vector3 } from 'three/webgpu';
import { HIT_AT, HIT_POINT, along, distanceLeft, ease, fireAt, fireColorAt, lightAt, lightColorAt } from '../event/script.js';

const NEAREST = 40;
const FARTHEST = 3000;
const SQUARE = new Vector3(HIT_POINT[0], HIT_POINT[1] + 4, HIT_POINT[2]);
const TOWN = 260;
const WIDEST = (132 * Math.PI) / 180;
const MAP = 4096;
const SHINES = 0.02;
const FILL = 0.032;
// The tone curve presses bright things together: without this a wall in the flare would not come near white.
const GAIN = 2.4;
// The fire of the crater: high enough that its shadow map covers the square's houses.
const FIRE_HIGH = 22;
const FIRE_REACH = 60;
// In the first moment the dome stands high and reaches far, or only the square is lit and the town goes black.
const BLAST_HIGH = 85;
const BLAST_REACH = 150;
const BLAST_DECAY = 0.7;

// The stock shadow of a spot light takes its view angle from the cone, which here is the whole sphere.
function fit(light) {
  const { camera } = this;
  camera.position.setFromMatrixPosition(light.matrixWorld);
  const away = camera.position.distanceTo(SQUARE);
  const angle = Math.min(WIDEST, 2 * Math.asin(Math.min(1, TOWN / away)));
  const near = Math.max(8, away - TOWN - 40);
  const far = away + TOWN;
  Object.assign(camera, { fov: (angle * 180) / Math.PI, aspect: 1, near, far });
  camera.updateProjectionMatrix();
  const towardTown = Math.min(1, Math.max(0, (away - TOWN) / TOWN));
  camera.lookAt(new Vector3(...HIT_POINT).lerp(SQUARE, towardTown));
  camera.updateMatrixWorld();
  this._updateMatrix(camera, this.matrix, this._frustum);
  // In metres turned into depth, because the depth of this camera is far from even.
  this.bias = (-0.08 * near * far) / (away * away * (far - near));
  this.normalBias = Math.max(0.05, (1.3 * 2 * away * Math.tan(angle / 2)) / MAP);
}

export function createFallLight(scene) {
  const light = new SpotLight(0xffffff, 0, 0, Math.PI, 0.001, 2);
  light.castShadow = true;
  light.shadow.mapSize.set(MAP, MAP);
  light.shadow.radius = 2.2;
  light.shadow.autoUpdate = false;
  light.shadow.updateMatrices = fit;
  light.position.set(...along(FARTHEST));
  light.target.position.copy(light.position).y -= 1;
  const fill = new HemisphereLight(0x9fbcf0, 0x8d6f55, 0);
  scene.add(light, light.target, fill);

  return {
    light,
    fill,
    update(time) {
      const away = Math.min(FARTHEST, Math.max(NEAREST, distanceLeft(HIT_AT - time)));
      const shine = lightAt(time);
      light.position.set(...along(away));
      light.target.position.copy(light.position).y -= 1;
      light.intensity = GAIN * shine * away * away;
      light.color.setRGB(...lightColorAt(time));
      fill.intensity = shine * FILL;
      const fire = fireAt(time);
      if (time >= HIT_AT) {
        const since = time - HIT_AT;
        const wide = 1 - ease(0.3, 1.1, since);
        light.position.set(HIT_POINT[0], HIT_POINT[1] + FIRE_HIGH + (BLAST_HIGH - FIRE_HIGH) * wide, HIT_POINT[2]);
        light.decay = 2 - (2 - BLAST_DECAY) * wide;
        light.target.position.copy(light.position).y -= 1;
        light.intensity = fire * (FIRE_REACH + (BLAST_REACH - FIRE_REACH) * wide) ** light.decay;
        light.color.setRGB(...fireColorAt(time));
        fill.intensity = fire * (0.006 + 0.016 * wide);
      } else light.decay = 2;
      if (shine > SHINES || fire > SHINES) light.shadow.needsUpdate = true;
    },
  };
}
