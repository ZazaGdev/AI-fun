const MOST_PIXELS = 2560 * 1440;
const STEPS = [1, 0.85, 0.72, 0.6];
const TOO_SLOW = 18;
const WATCHED = 90;
const HITCHES = 5;
const MOST_STEP = 0.1;

// The day never takes a longer step, but the picture scale has to be told the whole time, or it takes the slowest
// cards for quick ones and never helps them.
export function createTicks() {
  let last = null;
  return (now) => {
    const ms = last === null ? 0 : now - last;
    last = now;
    return { ms, seconds: Math.min(MOST_STEP, ms / 1000) };
  };
}

export function createScale(renderer, camera, picture) {
  let step = 0;
  let limit = TOO_SLOW;
  let before = 0;
  let times = [];
  const fit = () => {
    const ratio = Math.min(devicePixelRatio, Math.sqrt(MOST_PIXELS / (innerWidth * innerHeight)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  const go = (to) => {
    step = to;
    picture.setScale(STEPS[step]);
  };
  return {
    fit,
    get value() { return STEPS[step]; },
    note(ms) {
      // Not counted, because a hidden tab coming back gives 250 ms however fast the card is.
      if (ms <= 0 || ms >= 250) return;
      times.push(ms);
      if (times.length < WATCHED) return;
      const slow = times.filter((one) => one > limit).length;
      const kept = times.sort((a, b) => a - b).slice(0, WATCHED - HITCHES);
      const usual = kept.reduce((sum, one) => sum + one, 0) / kept.length;
      times = [];
      if (before && usual > before * 0.93) {
        limit = Math.max(limit, before * 1.15);
        before = 0;
        go(step - 1);
        return;
      }
      before = 0;
      if (slow > WATCHED * 0.6 && step < STEPS.length - 1) {
        before = usual;
        go(step + 1);
      }
    },
  };
}
