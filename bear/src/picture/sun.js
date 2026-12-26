import { DirectionalLight } from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { sunWorld } from './frame.js';
import { SUN_LIGHT } from './sky.js';

export const SHADOW_ONLY = 1;
const WOOD_EVERY = 4;

export function createSun(scene, sky) {
  sunWorld.value.copy(sky.sun);
  const light = new DirectionalLight(sky.sunColor, SUN_LIGHT);
  light.position.copy(sky.sun).multiplyScalar(30);
  light.castShadow = true;
  light.shadow.mapSize.set(4096, 4096);
  light.shadow.camera.near = 0.5;
  light.shadow.camera.far = 320;
  light.shadow.camera.layers.enable(0);
  light.shadow.camera.layers.enable(SHADOW_ONLY);
  light.shadow.bias = -0.00002;
  light.shadow.normalBias = 0.0012;
  light.shadow.radius = 2.5;
  const cascades = new CSMShadowNode(light, {
    cascades: 3, maxFar: 60, mode: 'custom', lightMargin: 110,
    customSplitsCallback: (count, near, far, breaks) => breaks.push(2.5 / far, 12 / far, 1),
  });
  light.shadow.shadowNode = cascades;
  scene.add(light, light.target);
  return {
    light,
    // The whole wood changes little from one picture to the next, so its map is drawn less often.
    renew(tick, all) {
      const wood = cascades.lights[2]?.shadow;
      if (!wood) return;
      wood.autoUpdate = false;
      if (all || tick % WOOD_EVERY === 0) wood.needsUpdate = true;
    },
  };
}
