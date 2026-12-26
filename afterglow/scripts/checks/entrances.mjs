import { createFight } from '../../src/sim/fight.js';
import { SEED } from '../../src/sim/feel.js';
import { FIRST_TRAIN } from '../../src/sim/levels/first-train.js';
import { lookingAt } from '../moments.mjs';
import { record } from '../fights.mjs';
import { GAME } from '../serve-frame.mjs';

const PILOTS = 30;
const PATCH = { width: 50, height: 40 };
const DOOR = 'train2';

function arriving() {
  for (let pilot = 1; pilot <= PILOTS; pilot++) {
    const run = record(pilot);
    if (run.over !== 'won') continue;
    const fight = createFight(FIRST_TRAIN, SEED);
    const events = [...fight.events];
    const rows = run.inputs.map((input) => {
      events.push(...fight.step(input));
      return { time: fight.time, bots: fight.bots.map(({ x, z, alive }) => ({ x, z, alive })) };
    });
    const doors = events.find((event) => event.type === 'open');
    const inside = events.find((event) => event.type === 'in' && event.door === DOOR && event.step === doors?.step);
    const west = events.find((event) => event.type === 'in' && event.door === 'west');
    if (!inside || !west) continue;
    const after = rows.findIndex((row) => row.time >= west.time + 0.4);
    if (!rows[after]?.bots[west.bot].alive) continue;
    const rest = events.find((event) => event.type === 'turn').time + FIRST_TRAIN.turn.glide + 0.2;
    return { inputs: run.inputs, doors: doors.step, riding: rows.findIndex((row) => row.time >= rest) + 1, west: { before: west.step - 1, after: after + 1, bot: rows[after].bots[west.bot] } };
  }
  throw new Error(`No made-up player of ${PILOTS} won a fight in which a bot steps into ${DOOR} as the doors open. Run npm test, then choose another DOOR in scripts/checks/entrances.mjs.`);
}

export async function middleOf(page, size, inputs, step, camera) {
  await page.evaluate(([i, s, v]) => window.__afterglow.moment(i, s, v), [inputs.slice(0, step), step, { camera, mode: 'none', armed: false }]);
  await page.waitForTimeout(150);
  const clip = { x: (size.width - PATCH.width) / 2, y: (size.height - PATCH.height) / 2, ...PATCH };
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
    canvas.drawImage(image, 0, 0);
    const { data: pixels } = canvas.getImageData(0, 0, image.width, image.height);
    const found = { orange: 0, light: 0 };
    const sum = [0, 0, 0];
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
      // Green well over blue, which the red-pink of orange under a pale pane is not.
      if (r > 160 && r - g > 60 && g - b > 30) found.orange++;
      sum[0] += r;
      sum[1] += g;
      sum[2] += b;
    }
    found.mean = sum.map((each) => Math.round(each / (pixels.length / 4)));
    found.light = Math.round(0.2126 * found.mean[0] + 0.7152 * found.mean[1] + 0.0722 * found.mean[2]);
    return found;
  }, png);
}

export async function entrances({ open, size }, out) {
  const { inputs, doors, riding, west } = arriving();
  const page = await open(`${GAME}#check`);
  await page.waitForTimeout(900);
  const [x, z] = FIRST_TRAIN.doors[DOOR].inside;
  // From beside the door, because the two edges of the shut leaves stand right before the bot.
  const atDoor = lookingAt([x + 0.9, 1.45, -2.2], [x, 1.36, z]);
  const told = (seen) => `${seen.orange} orange points of ${PATCH.width * PATCH.height}, mean ${seen.mean.join(' ')}`;

  const rider = await middleOf(page, size, inputs, riding, atDoor);
  out.expect('the bots ride in: one stands behind the shut door before it opens', rider.orange > 300, told(rider), 'figures.update in src/picture/figures.js draws who is still in fight.waiting, from fight.turnAt on');
  const behind = await middleOf(page, size, inputs, doors, atDoor);
  out.expect('a bot behind the glass of the train stays orange', behind.orange > 300, told(behind), 'the material "pane" in src/picture/materials.js must be nearly clear, and the front windows of src/picture/station/train.js must use it');

  const leaf = lookingAt([-10.4, 1.4, 0.5], [-13.06, 0.7, 0.5]);
  const shut = await middleOf(page, size, inputs, west.before, leaf);
  out.expect('the opening at the west end is shut by a dark leaf before a bot comes', shut.light < 115, `light ${shut.light}, mean ${shut.mean.join(' ')}`, 'createStairDoors in src/picture/station/stair-doors.js');
  const come = await middleOf(page, size, inputs, west.after, lookingAt([-10.4, 1.45, 0], [west.bot.x, 1.34, west.bot.z]));
  out.expect('0.4 s after it came the leaves are apart and the bot is seen', come.orange > 150, told(come), 'openingOf in src/picture/station/stair-doors.js');
}
