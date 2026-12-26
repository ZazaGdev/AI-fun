const DEG = Math.PI / 180;
const SIDE = 60 * DEG;
const UP = 37 * DEG;
const DOWN = 35 * DEG;
// Seconds in which the head comes to rest for the fishing, where it stays, or a click would not land where it was meant.
const SETTLE = 0.35;
const LEFT_ALONE = 2500;
const KEY_SPEED = 70 * DEG;
// Positive to the left, because the camera counts its yaw that way.
const TURN = { KeyA: 1, ArrowLeft: 1, KeyD: -1, ArrowRight: -1 };

const held = (value, most) => Math.max(-most, Math.min(most, value));

export const pointFrom = (event) => ({ x: held((2 * event.clientX) / innerWidth - 1, 1), y: held(1 - (2 * event.clientY) / innerHeight, 1) });

export function createLook() {
  const look = { yaw: 0, pitch: 0 };
  const want = { yaw: 0, pitch: 0 };
  const pointer = { x: 0, y: 0 };
  let moved = -Infinity;
  const down = new Set();
  addEventListener('keydown', (event) => {
    if (!TURN[event.code] && event.code !== 'ArrowUp' && event.code !== 'ArrowDown') return;
    event.preventDefault();
    down.add(event.code);
  });
  addEventListener('keyup', (event) => down.delete(event.code));
  addEventListener('blur', () => down.clear());

  const point = ({ x, y }) => Object.assign(pointer, { x, y });

  addEventListener('pointermove', (event) => {
    point(pointFrom(event));
    want.yaw = -pointer.x * SIDE;
    want.pitch = pointer.y * (pointer.y > 0 ? UP : DOWN);
    moved = performance.now();
  });

  return {
    look,
    pointer,
    point,
    set(yaw, pitch) {
      Object.assign(look, { yaw, pitch });
      Object.assign(want, look);
    },
    step(seconds, fishing = false) {
      for (const code of down) {
        if (fishing || !TURN[code]) continue;
        want.yaw = held(want.yaw + TURN[code] * KEY_SPEED * seconds, SIDE);
        moved = performance.now();
      }
      if (fishing) Object.assign(want, { yaw: 0, pitch: 0 });
      else if (performance.now() - moved > LEFT_ALONE) {
        const back = Math.exp(-seconds / 1.8);
        want.yaw *= back;
        want.pitch *= back;
      }
      const follow = 1 - Math.exp(-seconds / (fishing ? SETTLE : 0.16));
      look.yaw += (want.yaw - look.yaw) * follow;
      look.pitch += (want.pitch - look.pitch) * follow;
    },
  };
}
