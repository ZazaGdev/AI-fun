import { DirectionalLight } from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { sunWorld } from './frame.js';
import { SUN_LIGHT } from './sky.js';

export const SHADOW_ONLY = 1;

export function createSun(scene, sky) {
  sunWorld.value.copy(sky.sun);
  const light = new DirectionalLight(sky.sunColor, SUN_LIGHT);
  light.position.copy(sky.sun).multiplyScalar(30);
  light.castShadow = true;
  light.shadow.mapSize.set(4096, 4096);
  light.shadow.camera.near = 0.5;
  light.shadow.camera.far = 90;
  light.shadow.camera.layers.enable(0);
  light.shadow.camera.layers.enable(SHADOW_ONLY);
  light.shadow.bias = -0.00004;
  light.shadow.normalBias = 0.0012;
  light.shadow.radius = 2.5;
  light.shadow.shadowNode = new CSMShadowNode(light, {
    cascades: 3, maxFar: 24, mode: 'custom', lightMargin: 14,
    customSplitsCallback: (count, near, far, breaks) => breaks.push(2.2 / far, 7 / far, 1),
  });
  scene.add(light, light.target);
  return light;
}
