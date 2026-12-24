import { Euler, Vector3 } from 'three/webgpu';
import { clamp, mix } from '../ground/noise.js';
import { FREE, RISE_SECONDS, RISE_TO, RISING, VIEWS, WATCHING, after, createLookout, dryStart, leftByItself, placeOnTheWay, turnBetween } from './rise.js';

const KEYS = { KeyW: [0, 0, -1], KeyS: [0, 0, 1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] };
const LOWEST_OVER_GROUND = 0.35;
// Slower than the rise at its fastest, because a viewer who takes the camera there wants it to stop where it is.
const GLIDE_ON = 9;

export function createFlight(camera, element, { groundAt, waterAt, timeNow }) {
  const lookout = createLookout(waterAt);
  const held = new Set();
  const speed = new Vector3();
  const wish = new Vector3();
  const turn = new Euler(0, 0, 0, 'YXZ');
  const turnTo = { x: 0, y: 0 };
  let pace = 9;
  let dragging = false;
  let mode = FREE;
  let chosen = null;
  let rise = null;

  const take = () => {
    if (mode === RISING) {
      turnTo.x = turn.x;
      turnTo.y = turn.y;
      speed.clampLength(0, GLIDE_ON);
    }
    mode = after(mode, 'taken');
  };
  const look = (x, y) => {
    if (!x && !y) return;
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
    pace = clamp(pace * Math.exp(-event.deltaY * 0.001), 0.8, 90);
  }, { passive: false });
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey) return;
    held.add(event.code);
    if (KEYS[event.code]) take();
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
    const spot = typeof target === 'string' ? VIEWS[target] : target;
    if (!spot) throw new Error(`There is no viewpoint "${target}": use ${Object.keys(VIEWS).join(', ')} or {from, to, fov}.`);
    chosen = typeof target === 'string' ? target : null;
    mode = after(mode, chosen ? 'chosen' : 'given');
    lookout.forget();
    camera.position.set(...(chosen ? dryStart(spot.from, waterAt) : spot.from));
    camera.fov = spot.fov ?? 58;
    camera.updateProjectionMatrix();
    Object.assign(turnTo, anglesOf(spot));
    turn.set(turnTo.x, turnTo.y, 0);
    camera.quaternion.setFromEuler(turn);
    speed.set(0, 0, 0);
  }

  function goUp(seconds) {
    const { from, turn: first, fov } = rise;
    const goal = VIEWS[RISE_TO];
    const last = anglesOf(goal);
    rise.done += seconds;
    const part = rise.done / RISE_SECONDS;
    const { at, share } = placeOnTheWay(from, goal.from, part);
    if (seconds > 0) speed.set(...at).sub(camera.position).divideScalar(seconds);
    camera.position.set(...at);
    camera.fov = mix(fov, goal.fov, share);
    camera.updateProjectionMatrix();
    turnTo.x = turn.x = turnBetween(first.x, last.x, share);
    turnTo.y = turn.y = turnBetween(first.y, last.y, share);
    camera.quaternion.setFromEuler(turn);
    if (part < 1) return;
    mode = after(mode, 'arrived');
    speed.set(0, 0, 0);
  }

  function update(seconds) {
    wish.set(0, 0, 0);
    for (const [code, [x, y, z]] of Object.entries(KEYS)) if (held.has(code)) wish.add({ x, y, z });
    if (wish.lengthSq() > 0) take();
    if (mode === WATCHING && lookout.covered(camera.position.toArray(), timeNow())) {
      mode = after(mode, 'covered');
      rise = { from: camera.position.toArray(), turn: { x: turn.x, y: turn.y }, fov: camera.fov, done: 0 };
    }
    if (mode === RISING) {
      goUp(seconds);
      return;
    }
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

  return {
    view, update,
    restart() { if (leftByItself(mode)) view(chosen); },
    get mode() { return mode; },
  };
}
