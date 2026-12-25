const DEG = Math.PI / 180;
const SIDE = 60 * DEG;
const UP = 25 * DEG;
const DOWN = 35 * DEG;
const LEFT_ALONE = 2500;

export function createLook() {
  const look = { yaw: 0, pitch: 0 };
  const want = { yaw: 0, pitch: 0 };
  let moved = -Infinity;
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
