const DEG = Math.PI / 180;
const SIDE = 60 * DEG;
const UP = 37 * DEG;
const DOWN = 35 * DEG;
const LEFT_ALONE = 2500;
const KEY_SPEED = 70 * DEG;
// Positive to the left, because the camera counts its yaw that way.
const KEYS = { KeyA: 1, ArrowLeft: 1, KeyD: -1, ArrowRight: -1 };

export function createLook() {
  const look = { yaw: 0, pitch: 0 };
  const want = { yaw: 0, pitch: 0 };
  let moved = -Infinity;
  const down = new Set();
  addEventListener('keydown', (event) => {
    if (!KEYS[event.code]) return;
    event.preventDefault();
    down.add(event.code);
  });
  addEventListener('keyup', (event) => down.delete(event.code));
  addEventListener('blur', () => down.clear());
  addEventListener('pointermove', (event) => {
    const across = Math.max(-1, Math.min(1, 1 - (2 * event.clientX) / innerWidth));
    const up = Math.max(-1, Math.min(1, 1 - (2 * event.clientY) / innerHeight));
    want.yaw = across * SIDE;
    want.pitch = up * (up > 0 ? UP : DOWN);
    moved = performance.now();
  });
  return {
    look,
    set(yaw, pitch) {
      Object.assign(look, { yaw, pitch });
      Object.assign(want, look);
    },
    step(seconds) {
      for (const code of down) {
        want.yaw = Math.max(-SIDE, Math.min(SIDE, want.yaw + KEYS[code] * KEY_SPEED * seconds));
        moved = performance.now();
      }
      if (performance.now() - moved > LEFT_ALONE) {
        const back = Math.exp(-seconds / 1.8);
        want.yaw *= back;
        want.pitch *= back;
      }
      const follow = 1 - Math.exp(-seconds / 0.16);
      look.yaw += (want.yaw - look.yaw) * follow;
      look.pitch += (want.pitch - look.pitch) * follow;
    },
  };
}
