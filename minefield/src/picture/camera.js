import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { clamp, mix, smooth } from '../field/noise.js';

export const FAR = { distance: 10.5, pitch: 52, target: [0, 0, -0.08] };
export const NEAR = { distance: 1.2, pitch: 11.5 };
const FOV = 32;
const DESIGNED = 16 / 9;
const STEPS = 9;
const REACH = 3.4;

export function createView(width = 1920, height = 1080) {
  const camera = new PerspectiveCamera(FOV, width / height, 0.05, 2000);
  const home = new Vector3(...FAR.target);
  const goal = { zoom: 0, target: home.clone() };
  const shown = { zoom: 0, target: home.clone() };

  const farDistance = () => FAR.distance * Math.max(1, DESIGNED / camera.aspect);
  const distanceAt = (zoom) => farDistance() * (NEAR.distance / farDistance()) ** zoom;

  function place() {
    const distance = distanceAt(shown.zoom);
    const pitch = (mix(FAR.pitch, NEAR.pitch, smooth(0, 1, shown.zoom) ** 0.9) * Math.PI) / 180;
    camera.position.set(shown.target.x, shown.target.y + Math.sin(pitch) * distance, shown.target.z + Math.cos(pitch) * distance);
    // Because a low target and the flattest pitch together would put the eye among the blades.
    camera.position.y = Math.max(camera.position.y, 0.28);
    camera.lookAt(shown.target);
    camera.updateMatrixWorld();
  }
  place();

  return {
    camera,
    get zoom() { return shown.zoom; },
    get target() { return shown.target; },
    get distance() { return distanceAt(shown.zoom); },
    wheel(steps, anchor) {
      const zoom = clamp(goal.zoom - steps / STEPS, 0, 1);
      if (zoom === goal.zoom) return;
      const before = distanceAt(goal.zoom);
      const after = distanceAt(zoom);
      if (zoom > goal.zoom && anchor) {
        goal.target.sub(anchor).multiplyScalar(after / before).add(anchor);
      } else {
        goal.target.sub(home).multiplyScalar(clamp((farDistance() - after) / Math.max(0.01, farDistance() - before), 0, 1)).add(home);
      }
      goal.zoom = zoom;
      goal.target.x = clamp(goal.target.x, -REACH, REACH);
      goal.target.z = clamp(goal.target.z, -REACH, REACH);
      if (zoom === 0) goal.target.copy(home);
    },
    set({ zoom, target }) {
      goal.zoom = shown.zoom = zoom;
      goal.target.set(...(target ?? FAR.target));
      shown.target.copy(goal.target);
      place();
    },
    update(seconds) {
      const share = 1 - Math.exp(-seconds * 11);
      shown.zoom += (goal.zoom - shown.zoom) * share;
      shown.target.lerp(goal.target, share);
      if (Math.abs(goal.zoom - shown.zoom) < 1e-4) shown.zoom = goal.zoom;
      place();
    },
  };
}
