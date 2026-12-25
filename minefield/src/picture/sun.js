import { DirectionalLight, Vector3 } from 'three/webgpu';
import { sunWorld } from './frame.js';
import { SUN_LIGHT } from './sky.js';

const MAP = 4096;
const FAR_HALF = 5.6;

export function createSun(scene, sky) {
  sunWorld.value.copy(sky.sun);
  const light = new DirectionalLight(sky.sunColor, SUN_LIGHT);
  light.castShadow = true;
  light.shadow.mapSize.set(MAP, MAP);
  light.shadow.camera.near = 1;
  light.shadow.camera.far = 40;
  light.shadow.bias = -0.00012;
  light.shadow.normalBias = 0.0022;
  light.shadow.radius = 1.6;
  scene.add(light, light.target);

  const right = new Vector3();
  const above = new Vector3();
  right.crossVectors(new Vector3(0, 1, 0), sky.sun).normalize();
  above.crossVectors(sky.sun, right).normalize();
  const centre = new Vector3();
  let half = 0;

  return {
    light,
    // Snapped to whole points of the shadow picture, because a box that glides makes every shadow edge crawl.
    follow(target, distance) {
      const close = Math.min(1, Math.max(0, (distance - 1.2) / 9.3));
      const wanted = Math.round((2.6 + (FAR_HALF - 2.6) * close) * 5) / 5;
      if (wanted !== half) {
        half = wanted;
        const camera = light.shadow.camera;
        Object.assign(camera, { left: -half, right: half, top: half, bottom: -half });
        camera.updateProjectionMatrix();
      }
      const pixel = (2 * half) / MAP;
      const x = Math.round(target.dot(right) / pixel) * pixel;
      const y = Math.round(target.dot(above) / pixel) * pixel;
      centre.copy(right).multiplyScalar(x).addScaledVector(above, y).addScaledVector(sky.sun, target.dot(sky.sun));
      light.target.position.copy(centre);
      light.position.copy(centre).addScaledVector(sky.sun, 20);
      light.target.updateMatrixWorld();
    },
  };
}
