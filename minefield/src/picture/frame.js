import { Matrix4, Vector3 } from 'three/webgpu';
import { mrt, packNormalToRGB, uniform, varying, vec4 } from 'three/tsl';

export const viewProj = uniform(new Matrix4());
export const viewProjBefore = uniform(new Matrix4());
export const pixelAtOne = uniform(0.00055);
export const eye = uniform(new Vector3());
export const sunWorld = uniform(new Vector3(0, 1, 0));
export const clockNow = uniform(0);
export const clockBefore = uniform(0);

let drawn = false;

export function setFrame(camera, height) {
  camera.updateMatrixWorld();
  if (drawn) viewProjBefore.value.copy(viewProj.value);
  viewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  if (!drawn) viewProjBefore.value.copy(viewProj.value);
  drawn = true;
  eye.value.copy(camera.position);
  pixelAtOne.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
}

export function speedOf(now, before) {
  const a = varying(viewProj.mul(vec4(now, 1)));
  const b = varying(viewProjBefore.mul(vec4(before, 1)));
  return a.xy.div(a.w).sub(b.xy.div(b.w));
}

export const ownSpeed = (now, before) => mrt({ velocity: speedOf(now, before) });

// The occlusion strength travels in the normal's alpha, because blades shade their own roots and would be darkened twice.
export const marked = (now, before, normal, occlusion) => mrt({ velocity: speedOf(now, before), normal: vec4(packNormalToRGB(normal), occlusion) });
