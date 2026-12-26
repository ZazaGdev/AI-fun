const MOST_PIXELS = 2560 * 1440;
const STEPS = [1, 0.85, 0.72, 0.6];
const TOO_SLOW = 18;
const WATCHED = 90;
const HITCHES = 5;
const CALM = 20;

// The whole time for the scale and a cut one for the game's clock, because a card that needs 130 ms a picture reads as
// one that wins no time with fewer pixels once it is cut to 100.
export function pictureTime(last, time) {
  const real = last === null ? 0 : time - last;
  return { real, seconds: Math.min(0.1, real / 1000) };
}

export function createScale(renderer, camera, picture) {
  let step = 0;
  let limit = TOO_SLOW;
  let before = 0;
  let times = [];
  let calm = 0;
  let wait = CALM;
  let raised = false;
  const fit = () => {
    // A website that folds its frame away would have every picture ask the card for a texture of 0 by 0.
    if (!innerWidth || !innerHeight) return;
    const ratio = Math.min(devicePixelRatio, Math.sqrt(MOST_PIXELS / (innerWidth * innerHeight)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  const go = (to) => {
    step = to;
    calm = 0;
    picture.setScale(STEPS[step]);
  };
  return {
    fit,
    get value() { return STEPS[step]; },
    note(ms) {
      // Not counted, because after a wait this long the time says nothing of the card: a frame scrolled out of view draws nothing.
      if (ms <= 0 || ms >= 1000) return;
      times.push(ms);
      if (times.length < WATCHED) return;
      const slow = times.filter((one) => one > limit).length;
      const quick = times.every((one) => one <= (limit * 2) / 3);
      const kept = times.sort((a, b) => a - b).slice(0, WATCHED - HITCHES);
      const usual = kept.reduce((sum, one) => sum + one, 0) / kept.length;
      times = [];
      // A screen of 50 Hz is never faster than 20 ms, so fewer pixels that win no time are given back.
      if (before && usual > before * 0.93) {
        limit = Math.max(limit, before * 1.15);
        before = 0;
        go(step - 1);
        return;
      }
      before = 0;
      if (slow > WATCHED * 0.6 && step < STEPS.length - 1) {
        before = usual;
        if (raised) wait *= 2;
        raised = false;
        go(step + 1);
        return;
      }
      calm = step > 0 && quick ? calm + 1 : 0;
      if (calm < wait) return;
      raised = true;
      go(step - 1);
    },
  };
}
