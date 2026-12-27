// A bake of the whole town runs for a long time, so it must neither fail at its end nor go on in silence.

// A key of the fall file holds 64 m from home along each axis. The metre less is for the step between two looks and for
// the easing apart after the run.
export const FAR = 63;

const lasting = (seconds) => (seconds < 90 ? `${seconds.toFixed(0)} s` : `${(seconds / 60).toFixed(0)} min`);

// A wall part is stopped the sooner the farther out the things on it sit, as a turn can carry them beyond it.
export const roomOf = (riders, far) => far - 2 * Math.max(0, ...riders.map(({ off }) => Math.hypot(...off)));

// Stops a body where the file ends, or the packing would throw after all the work. It goes on falling from there.
export function holdNear({ made, body, room }, pose, since, stopped) {
  if (body.at.every((home, k) => Math.abs(pose[k] - home) <= room)) return pose;
  const v = made.linvel();
  const speed = [v.x, v.y, v.z];
  body.at.forEach((home, k) => {
    if (Math.abs(pose[k] - home) <= room) return;
    pose[k] = home + Math.sign(pose[k] - home) * room;
    speed[k] = 0;
  });
  made.setTranslation({ x: pose[0], y: pose[1], z: pose[2] }, true);
  made.setLinvel({ x: speed[0], y: speed[1], z: speed[2] }, true);
  stopped.set(body.id, stopped.get(body.id) ?? `${body.kind} ${body.id} of house ${body.house} got ${room.toFixed(0)} m from home at ${since.toFixed(1)} s and was stopped there, as the fall file holds no more: see its push in scripts/fall/blast.mjs.`);
  return pose;
}

export function clockOf(say) {
  const begun = performance.now();
  let mark = null;
  const spent = () => `${lasting((performance.now() - begun) / 1000)} spent`;
  return {
    stage: (what) => say(`${what}, ${spent()}`),
    second(step, steps, hz, awake) {
      const now = performance.now();
      const rest = mark ? `, at most about ${lasting(((steps - step) * (now - mark.now)) / (step - mark.step) / 1000)} more for the run` : '';
      mark = { step, now };
      say(`${step / hz} of ${steps / hz} s simulated: ${awake} awake, ${spent()}${rest}`);
    },
  };
}
