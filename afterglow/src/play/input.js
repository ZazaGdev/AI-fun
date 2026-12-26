const MOVES = {
  KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0],
  KeyD: [0, 1], ArrowRight: [0, 1], KeyA: [0, -1], ArrowLeft: [0, -1],
};
const RADIANS_PER_PIXEL = 0.0022;
const PITCH_MOST = 1.45;
export const EDGE = { share: 0.12, yawSpeed: 2.6, pitchSpeed: 1.4 };

export function edgePull(at, size) {
  const band = size * EDGE.share;
  if (at < band) return -Math.min(1, (band - at) / band);
  if (at > size - band) return Math.min(1, (at - (size - band)) / band);
  return 0;
}

export function createInput(surface, { onClick, onAgain, onSound, onPause, turns = () => true, mayLock = () => true }) {
  const held = new Set();
  let yaw = 0;
  let pitch = 0;
  let pressed = null;
  let mouse = null;
  let locked = false;
  let hadLock = false;

  const clampPitch = () => { pitch = Math.max(-PITCH_MOST, Math.min(PITCH_MOST, pitch)); };

  // Chrome refuses the lock for a good second after Esc, and playing on with a loose pointer spins the view. A page that
  // never had the lock (a locked frame) plays by its edges.
  function refused() {
    if (hadLock) onPause();
  }

  function lock() {
    if (locked || !mayLock() || !surface.requestPointerLock) return;
    try {
      surface.requestPointerLock()?.catch(refused);
    } catch {
      // Later, or the click that asked would end the pause again at once.
      queueMicrotask(refused);
    }
  }

  function release() {
    held.clear();
    mouse = null;
    onPause();
  }

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (MOVES[event.code]) {
      held.add(event.code);
      event.preventDefault();
    }
    if (event.repeat) return;
    if (event.code === 'KeyR' && onAgain()) lock();
    if (event.code === 'KeyM') onSound();
    if (event.code === 'Escape') onPause();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('mousedown', (event) => {
    const throws = event.button === 2;
    if (event.button !== 0 && !throws) return;
    event.preventDefault();
    // In a frame the keys go elsewhere until the frame is focused, and the line above stops the browser from doing it.
    window.focus();
    mouse = { x: event.clientX, y: event.clientY };
    // With its direction, because the mouse moves on before the next picture asks for the press.
    if (throws) pressed = { yaw, pitch, throw: true };
    else {
      lock();
      if (!onClick()) pressed = { yaw, pitch };
    }
  });
  window.addEventListener('mousemove', (event) => {
    mouse = { x: event.clientX, y: event.clientY };
    if (!turns()) return;
    yaw -= event.movementX * RADIANS_PER_PIXEL;
    pitch -= event.movementY * RADIANS_PER_PIXEL;
    clampPitch();
  });
  document.documentElement.addEventListener('mouseleave', () => { mouse = null; });
  window.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  document.addEventListener('pointerlockchange', () => {
    const now = document.pointerLockElement === surface;
    if (locked && !now) release();
    locked = now;
    hadLock ||= now;
  });

  return {
    get locked() { return locked; },
    reset() {
      yaw = 0;
      pitch = 0;
      pressed = null;
    },
    face(to) {
      yaw = to.yaw;
      pitch = to.pitch;
    },
    read(dt, turning) {
      if (!locked && mouse && turning) {
        yaw -= edgePull(mouse.x, window.innerWidth) * EDGE.yawSpeed * dt;
        pitch -= edgePull(mouse.y, window.innerHeight) * EDGE.pitchSpeed * dt;
        clampPitch();
      }
      let forward = 0;
      let strafe = 0;
      for (const code of held) {
        forward += MOVES[code][0];
        strafe += MOVES[code][1];
      }
      const press = pressed;
      pressed = null;
      return { input: { forward: Math.sign(forward), strafe: Math.sign(strafe), yaw, pitch }, press };
    },
  };
}
