import { Euler, Vector3 } from 'three/webgpu';
import { clamp } from '../ground/noise.js';

export const VIEWS = {
  beach: { key: '1', name: 'Beach', from: [50, 4.4, 4], to: [-40, 1.4, 26], fov: 58 },
  street: { key: '2', name: 'Street', from: [122, 10.8, 1.5], to: [66, 4, -1], fov: 60 },
  above: { key: '3', name: 'Above', from: [215, 74, -128], to: [52, 0, 18], fov: 52 },
  wall: { key: '4', name: 'Sea wall', from: [70, 4.1, 34], to: [40, 2.9, -10], fov: 60 },
  roof: { key: '5', name: 'Rooftop', from: [104, 27, 44], to: [20, 2, 6], fov: 60 },
};

const KEYS = { KeyW: [0, 0, -1], KeyS: [0, 0, 1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] };
const LOWEST_OVER_GROUND = 0.35;

export function createFlight(camera, element, groundAt) {
  const held = new Set();
  const speed = new Vector3();
  const wish = new Vector3();
  const turn = new Euler(0, 0, 0, 'YXZ');
  const turnTo = { x: 0, y: 0 };
  let pace = 9;
  let dragging = false;

  const look = (x, y) => {
    turnTo.y -= x * 0.0022;
    turnTo.x = clamp(turnTo.x - y * 0.0022, -1.55, 1.55);
  };
  element.addEventListener('pointerdown', (event) => {
    dragging = true;
    element.setPointerCapture(event.pointerId);
  });
  const letGo = () => { dragging = false; };
  element.addEventListener('pointerup', letGo);
  element.addEventListener('pointercancel', letGo);
  element.addEventListener('dblclick', () => element.requestPointerLock());
  element.addEventListener('pointermove', (event) => { if (dragging || document.pointerLockElement === element) look(event.movementX, event.movementY); });
  element.addEventListener('wheel', (event) => {
    event.preventDefault();
    pace = clamp(pace * Math.exp(-event.deltaY * 0.001), 0.8, 90);
  }, { passive: false });
  addEventListener('keydown', (event) => { if (!event.ctrlKey && !event.metaKey) held.add(event.code); });
  addEventListener('keyup', (event) => held.delete(event.code));
  addEventListener('blur', () => {
    held.clear();
    letGo();
  });

  function view(target) {
    const spot = typeof target === 'string' ? VIEWS[target] : target;
    if (!spot) throw new Error(`There is no viewpoint "${target}": use ${Object.keys(VIEWS).join(', ')} or {from, to, fov}.`);
    camera.position.set(...spot.from);
    camera.fov = spot.fov ?? 58;
    camera.updateProjectionMatrix();
    camera.lookAt(...spot.to);
    turn.setFromQuaternion(camera.quaternion);
    turnTo.x = turn.x;
    turnTo.y = turn.y;
    turn.z = 0;
    speed.set(0, 0, 0);
  }

  function update(seconds) {
    wish.set(0, 0, 0);
    for (const [code, [x, y, z]] of Object.entries(KEYS)) if (held.has(code)) wish.add({ x, y, z });
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(pace * (held.has('ShiftLeft') || held.has('ShiftRight') ? 4 : 1));
    const softly = 1 - Math.exp(-seconds * 6);
    const { y } = wish;
    wish.y = 0;
    wish.applyEuler(turn);
    wish.y += y;
    speed.lerp(wish, softly);
    camera.position.addScaledVector(speed, seconds);
    const { x, z } = camera.position;
    camera.position.set(clamp(x, -1500, 900), clamp(camera.position.y, groundAt(x, z) + LOWEST_OVER_GROUND, 600), clamp(z, -1500, 1500));
    const near = 1 - Math.exp(-seconds * 22);
    turn.x += (turnTo.x - turn.x) * near;
    turn.y += (turnTo.y - turn.y) * near;
    camera.quaternion.setFromEuler(turn);
  }

  return { view, update };
}
