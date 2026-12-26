// Passed whole to page.evaluate, so it may use nothing from outside its own body.
export function direct({ moves, zooms, rest, leave, step }) {
  const t = window.__minefield;
  const canvas = document.querySelector('canvas');
  const DIP = 0.14;
  const chance = (i, salt) => {
    const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const square = (i) => [i % 9, Math.floor(i / 9)];
  const smooth = (u) => u * u * u * (10 - 15 * u + 6 * u * u);
  const clamp = (u) => Math.min(1, Math.max(0, u));

  const plan = moves.map(([at, what, to], i) => {
    const [x, y] = square(to);
    const [fx, fy] = i ? square(moves[i - 1][2]) : [12, 12];
    const long = 0.25 + 0.35 * Math.min(1, Math.hypot(x - fx, y - fy) / 7);
    const waits = 0.16 + 0.14 * chance(i, 1);
    const start = Math.max(i ? moves[i - 1][0] + 0.12 : 0, at - waits - long);
    return { at, what, to, start, arrive: start + long, bend: (0.07 + 0.09 * chance(i, 2)) * (chance(i, 3) < 0.5 ? -1 : 1), dx: (chance(i, 4) - 0.5) * 0.12, dz: (chance(i, 5) - 0.5) * 0.1 };
  });

  const svg = (name, attributes, into) => {
    const made = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
    return into.appendChild(made);
  };
  const arrow = document.body.appendChild(document.createElement('div'));
  arrow.style.cssText = 'position:fixed;left:0;top:0;z-index:10;pointer-events:none;transform-origin:1px 1px';
  const picture = svg('svg', { width: 21, height: 30, viewBox: '0 0 21 30', style: 'display:block;overflow:visible' }, arrow);
  svg('path', { d: 'M1 1 L1 23.5 L6.4 18.4 L10.2 27.6 L14.6 25.8 L10.8 16.8 L18.4 16.8 Z', fill: '#f2eee1', stroke: '#17150f', 'stroke-width': 1.7, 'stroke-linejoin': 'round' }, picture);

  // A hand does not hit the dead middle, but a plate or a flag standing in front may leave only another part free.
  function aim(move) {
    for (const [dx, dz] of [[move.dx, move.dz], [0, 0], [0, 0.12], [-0.12, 0.08], [0.12, 0.08], [0, -0.12]]) {
      const at = t.screen(move.to, dx, dz);
      if (t.squareUnder(...at) === move.to) return at;
    }
    return t.screen(move.to);
  }

  const fades = new Map();
  let time = 0;
  let next = 0;
  let going = -1;
  let from = rest;
  let pos = rest;
  let level = 0;
  let clicked = -1;

  function hand() {
    const move = plan[next];
    if (move && time >= move.start) {
      if (going !== next) {
        going = next;
        from = pos;
      }
      const u = clamp((time - move.start) / (move.arrive - move.start));
      const to = aim(move);
      const [mx, my] = [to[0] - from[0], to[1] - from[1]];
      const middle = [(from[0] + to[0]) / 2 - my * move.bend, (from[1] + to[1]) / 2 + mx * move.bend];
      const s = smooth(u);
      pos = [0, 1].map((k) => (1 - s) ** 2 * from[k] + 2 * (1 - s) * s * middle[k] + s * s * to[k]);
    } else if (!move) {
      const s = smooth(clamp((time - plan.at(-1).at - 0.7) / 1.3));
      if (!s) from = pos;
      else pos = [0, 1].map((k) => from[k] + (leave[k] - from[k]) * s);
    }
  }

  const pointer = (type, button) => canvas.dispatchEvent(new PointerEvent(type, { clientX: pos[0], clientY: pos[1], button, bubbles: true }));

  function click(move) {
    const under = t.squareUnder(...pos);
    if (under !== move.to) throw new Error(`At ${move.at} s the cursor stands on square ${under} and not on ${move.to}: move that click or the zoom beside it in scripts/film/games.js.`);
    const button = move.what === 'flag' ? 2 : 0;
    pointer('pointerdown', button);
    if (!button) pointer('pointerup', button);
    const { open, flagged, phase } = t.state();
    const done = button ? flagged.includes(move.to) : open.includes(move.to) || phase === 'lost';
    if (!done) throw new Error(`The ${move.what} of square ${move.to} at ${move.at} s did nothing: see the pointer handlers in src/main.js and the moves in scripts/film/games.js.`);
    clicked = time;
  }

  // The game's own wheel, so that the view goes only where a player's could.
  function zoom() {
    let start = 0;
    let wanted = level;
    for (const [begin, end, goal] of zooms) {
      if (time >= begin) wanted = start + (goal - start) * smooth(clamp((time - begin) / (end - begin)));
      start = goal;
    }
    if (wanted === level) return;
    // A hair more than the way back, because sums of fractions can stop just short of the whole field.
    const delta = wanted - level - (wanted === 0 ? 0.001 : 0);
    canvas.dispatchEvent(new WheelEvent('wheel', { clientX: pos[0], clientY: pos[1], deltaY: -900 * delta, cancelable: true }));
    level = wanted;
  }

  // The words fade by the clock on the wall, which runs many times too fast beside pictures taken one by one.
  function fade() {
    for (const animation of document.getAnimations()) {
      if (!fades.has(animation)) {
        animation.pause();
        fades.set(animation, time);
      }
    }
    for (const [animation, began] of fades) {
      const at = (time - began) * 1000;
      if (at < animation.effect.getComputedTiming().endTime) animation.currentTime = at;
      else {
        animation.finish();
        fades.delete(animation);
      }
    }
  }

  window.__film = {
    async picture(keep) {
      hand();
      while (next < plan.length && plan[next].at <= time) {
        click(plan[next]);
        next++;
      }
      zoom();
      t.point(t.squareUnder(...pos));
      const kept = keep ? await t.shoot(step) : await t.run(step);
      const dip = clicked < 0 ? 0 : Math.sin(Math.PI * clamp((time - clicked) / DIP));
      arrow.style.transform = `translate(${pos[0] - 1}px, ${pos[1] - 1 + 2.5 * dip}px) scale(${1 - 0.1 * dip})`;
      fade();
      time += step;
      return { cursor: pos, kept: kept ?? null };
    },
  };
}
