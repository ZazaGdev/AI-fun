import { Matrix4, Vector3 } from 'three/webgpu';
import { mrt, uniform, varying, vec4 } from 'three/tsl';

export const viewProj = uniform(new Matrix4());
export const viewProjBefore = uniform(new Matrix4());
export const pixelAtOne = uniform(0.00125);
export const frameTick = uniform(0);
export const sunWorld = uniform(new Vector3(0, 1, 0));

export function setFrame(camera, height, tick = 0) {
  frameTick.value = tick % 32;
  camera.updateMatrixWorld();
  viewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  pixelAtOne.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
}

export function ownSpeed(now, before) {
  const a = varying(viewProj.mul(vec4(now, 1)));
  const b = varying(viewProjBefore.mul(vec4(before, 1)));
  return mrt({ velocity: a.xy.div(a.w).sub(b.xy.div(b.w)) });
}
