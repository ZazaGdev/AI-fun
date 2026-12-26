export function report(part) {
  const lines = [];
  const counts = { failed: 0, notRun: 0 };
  return {
    lines,
    counts,
    expect(name, good, got = '', fix = '') {
      if (!good) counts.failed++;
      const found = got === '' ? '' : `: ${got}`;
      lines.push(`${good ? 'ok  ' : 'FAIL'} ${part}: ${name}${found}${good || !fix ? '' : `. Fix: ${fix}`}`);
    },
    notRun(name, why) {
      counts.notRun++;
      lines.push(`--   ${part}: ${name}: NOT RUN, ${why}`);
    },
    note: (text) => lines.push(`     ${part}: ${text}`),
  };
}

export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export const stateOf = (frame) => frame.evaluate(() => window.__afterglow.state());

export const eventsOf = async (frame, type) => JSON.parse(await frame.evaluate(() => window.__afterglow.events('first'))).filter((event) => event.type === type);

export async function until(frame, test, seconds = 5) {
  const end = Date.now() + seconds * 1000;
  let state = await stateOf(frame);
  while (!test(state) && Date.now() < end) {
    await pause(50);
    state = await stateOf(frame);
  }
  return state;
}

// With the pictures held no step runs between the key and the look at the fight, so it can be compared with a new one.
export async function restartsWhole(page, frame, out, when) {
  await frame.evaluate(() => window.__afterglow.hold(true));
  await page.keyboard.press('r');
  const unlike = await frame.evaluate(() => window.__afterglow.unlikeNew());
  await frame.evaluate(() => window.__afterglow.hold(false));
  out.expect(`R ${when} restarts the whole fight`, !unlike.length, unlike.length ? `${unlike.join(', ')} unlike a new fight` : '', 'set it in fight.restart in src/sim/fight.js');
}

export const middleOfScreen = (size) => [size.width / 2, size.height / 2];
