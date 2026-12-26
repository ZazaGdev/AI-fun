// Runs inside the page: who holds the mouse in the film. Everything follows from the number of the picture, so that
// every run of the film is the same day.
export function director() {
  const b = window.__bear;
  const STIFF = 13;
  const WAITS = 0.55;
  const mouse = { x: 0.12, y: 0.1, vx: 0, vy: 0 };
  const looks = [];
  const presses = [];
  const begun = new Map();
  let rested = 0;
  let ready = false;
  let caught = 0;

  const cursor = new Image();
  const rule = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).find((one) => one.selectorText === 'body.fishing canvas');
  cursor.src = rule.style.cursor.match(/url\("(.+?)"\) 16 22/)[1].replaceAll('\\"', '"');
  // Larger than on a screen, because a film is mostly watched small.
  cursor.style.cssText = 'position:fixed;width:44px;height:44px;margin:-30px 0 0 -22px;pointer-events:none;z-index:9;display:none';
  document.body.append(cursor);

  function towards(to, seconds) {
    for (const [at, speed] of [['x', 'vx'], ['y', 'vy']]) {
      mouse[speed] += (STIFF * STIFF * (to[at] - mouse[at]) - 2 * STIFF * mouse[speed]) * seconds;
      mouse[at] += mouse[speed] * seconds;
    }
  }

  function fish(state) {
    let best = null;
    for (const thing of state.things) {
      if (thing.kept || thing.sliding || thing.place[1] < -0.75) continue;
      const at = b.onScreen(thing.place);
      if (!at || Math.abs(at.x) > 0.93 || Math.abs(at.y) > 0.93) continue;
      if (!best || thing.startTime < best.thing.startTime) best = { thing, at };
    }
    return best;
  }

  const wide = ({ phase, share }) => (phase === 'walk' ? 0.16 * Math.sin(share * 2 * Math.PI) * Math.min(1, (1 - share) * 5) : 0);

  // Set by hand, because the pictures are taken slower than the film shows them and CSS goes by the real clock.
  function moveByHand(n) {
    for (const one of document.getAnimations()) {
      if (!begun.has(one)) begun.set(one, n);
      one.pause();
      const at = ((n - begun.get(one)) * 1000) / 60;
      if (at >= one.effect.getComputedTiming().endTime) one.finish();
      else one.currentTime = at;
    }
  }

  window.__film = {
    async picture(n, steps) {
      if (!ready) {
        ready = true;
        await b.byHand();
        b.runTo('waking', 0);
        b.view('bear');
      }
      const state = b.state();
      if (state.phase === 'card' || state.day > 1) return { done: true };
      const fishing = state.phase === 'fishing';
      const yaw = wide(state);
      let chomp = state.phase === 'bed' && state.phaseTime > WAITS && !presses.length;
      if (fishing) {
        const found = fish(state);
        rested += steps / 120;
        if (found) {
          towards(found.at, steps / 120);
          const near = Math.hypot((found.at.x - mouse.x) * 1.78, found.at.y - mouse.y) < 0.09;
          // Near the top of its leap, as one clicks who watches it come.
          const high = found.thing.direction[1] * found.thing.speed < 2.2;
          chomp = near && high && state.doing === 'free' && rested > 0.35;
        } else towards({ x: mouse.x * 0.98, y: mouse.y * 0.98 }, steps / 120);
      }
      const at = fishing ? { point: { x: mouse.x, y: mouse.y } } : { yaw };
      b.input(at);
      if (chomp) {
        rested = 0;
        const { aim } = b.state();
        presses.push({ step: n * steps, yaw: aim.yaw, pitch: aim.pitch });
        b.input({ ...at, chomp: true });
      }
      looks.push(yaw);
      cursor.style.display = fishing ? 'block' : 'none';
      cursor.style.left = `${(mouse.x + 1) * 50}%`;
      cursor.style.top = `${(1 - mouse.y) * 50}%`;
      await b.byHand(steps);
      moveByHand(n);
      const now = b.state();
      if (now.day === 1) caught = Math.max(caught, now.caught);
      return { done: false, phase: now.phase };
    },
    played: () => ({ looks, presses, steps: looks.length * 2, caught, seed: 1 }),
  };
}
