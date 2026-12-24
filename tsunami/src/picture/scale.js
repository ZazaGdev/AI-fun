const MOST_PIXELS = 2560 * 1440;
const STEPS = [1, 0.85, 0.72, 0.6];
const TOO_SLOW = 18;
const WATCHED = 90;

export function createScale(renderer, camera, picture) {
  let step = 0;
  let slow = 0;
  let seen = 0;
  const fit = () => {
    const ratio = Math.min(devicePixelRatio, Math.sqrt(MOST_PIXELS / (innerWidth * innerHeight)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  return {
    fit,
    get value() { return STEPS[step]; },
    note(ms) {
      if (ms <= 0 || ms > 200) return;
      seen++;
      if (ms > TOO_SLOW) slow++;
      if (seen < WATCHED) return;
      if (slow > WATCHED * 0.6 && step < STEPS.length - 1) {
        step++;
        picture.setScale(STEPS[step]);
      }
      seen = 0;
      slow = 0;
    },
  };
}
