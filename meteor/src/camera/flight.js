import { Euler, Vector3 } from 'three/webgpu';
import { HIT_AT, ease } from '../event/script.js';
import { clamp } from '../ground/noise.js';
import { shotAt } from './film.js';
import { VIEWS } from './views.js';

const KEYS = { KeyW: [0, 0, -1], KeyS: [0, 0, 1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] };
const LOWEST_OVER_GROUND = 0.35;
const LOWEST_OVER_SEA = 0.5;

// Held up until late, because at its true speed the stone is still above the roofs a tenth of a second before the hit.
export const followAt = (time) => ease(0, 1.6, time) * (1 - ease(HIT_AT - 0.6, HIT_AT, time));

export function createFlight(camera, element, { groundAt, walls }) {
  const held = new Set();
  const speed = new Vector3();
  const wish = new Vector3();
  const turn = new Euler(0, 0, 0, 'YXZ');
  const turnTo = { x: 0, y: 0 };
  let pace = 9;
  let dragging = false;

  let spot = null;
  let tilt = 0;
  let aimed = null;
  // The way it looks at this moment becomes the viewer's own, so that taking the camera does not make it jump.
  const take = () => {
    spot = null;
    if (aimed) {
      turn.set(aimed.x, aimed.y, 0);
      Object.assign(turnTo, aimed);
    } else {
      turn.x += tilt;
      turnTo.x += tilt;
    }
    tilt = 0;
    aimed = null;
  };
  const look = (x, y) => {
    take();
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
    take();
    pace = clamp(pace * Math.exp(-event.deltaY * 0.001), 0.8, 90);
  }, { passive: false });
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey) return;
    held.add(event.code);
    if (event.code in KEYS) take();
  });
  addEventListener('keyup', (event) => held.delete(event.code));
  addEventListener('blur', () => {
    held.clear();
    letGo();
  });

  const anglesOf = ({ from, to }) => {
    const [x, y, z] = to.map((v, k) => v - from[k]);
    return { x: Math.atan2(y, Math.hypot(x, z)), y: Math.atan2(-x, -z) };
  };

  function view(target) {
    spot = typeof target === 'string' ? VIEWS[target] : target;
    tilt = 0;
    aimed = null;
    if (!spot) throw new Error(`There is no viewpoint "${target}": use ${Object.keys(VIEWS).join(', ')} or {from, to, fov}.`);
    camera.position.set(...spot.from);
    camera.fov = spot.fov ?? 58;
    camera.updateProjectionMatrix();
    Object.assign(turnTo, anglesOf(spot));
    turn.set(turnTo.x, turnTo.y, 0);
    camera.quaternion.setFromEuler(turn);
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
    const from = camera.position.toArray();
    const to = walls.slide(from, [from[0] + speed.x * seconds, from[1] + speed.y * seconds, from[2] + speed.z * seconds]);
    const x = clamp(to[0], -1500, 900);
    const z = clamp(to[2], -1500, 1500);
    camera.position.set(x, clamp(to[1], Math.max(groundAt(x, z) + LOWEST_OVER_GROUND, x < 60 ? LOWEST_OVER_SEA : -Infinity), 600), z);
    const near = 1 - Math.exp(-seconds * 22);
    turn.x += (turnTo.x - turn.x) * near;
    turn.y += (turnTo.y - turn.y) * near;
    camera.quaternion.setFromEuler(turn);
  }

  const widenTo = (fov) => {
    if (fov === camera.fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };

  function follow(time) {
    if (!spot?.follow) return;
    const since = time - HIT_AT;
    if (since <= 0) {
      const much = followAt(time);
      aimed = null;
      tilt = (spot.follow.tilt * much * Math.PI) / 180;
      camera.position.set(...spot.from);
      camera.quaternion.setFromEuler(new Euler(turn.x + tilt, turn.y, 0, 'YXZ'));
      widenTo((spot.fov ?? 58) + spot.follow.widen * much);
      return;
    }
    const shot = shotAt(spot, since);
    const { x, y } = anglesOf(shot);
    aimed = { x: x + shot.tilt, y };
    tilt = 0;
    camera.position.set(...shot.from);
    camera.quaternion.setFromEuler(new Euler(aimed.x + shot.shake[0], aimed.y + shot.shake[1], 0, 'YXZ'));
    widenTo(shot.fov);
  }

  return { view, update, follow };
}
