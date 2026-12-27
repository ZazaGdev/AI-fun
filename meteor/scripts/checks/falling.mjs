import { report } from './report.mjs';

// Cracked, letting go, in the air, landing and at rest.
const TIMES = [0.12, 0.4, 0.9, 1.7, 3.2, 9];
// Each picture gets a time of its own, or a fault of the pass for the picture before would not show.
const PAIRS = [[0.033, -1], [0.123, 0.111], [0.401, 0.388], [0.903, 0.887], [1.703, 1.687], [3.207, 40], [40, 0.071]];
const EVERY = 5;
const EVERY_LUMP = 7;
// Both in metres and as a quaternion; single precision on the card is good for far less than this.
const OFF = 0.004;

export async function falling(page) {
  const got = await page.evaluate(async ([pairs, every]) => {
    const { city } = window.__meteor;
    const { pieces, fall } = city;
    if (!fall) return null;
    const ids = [...fall.bodies.keys()].filter((id, n) => n % every === 0);
    let most = 0, worst = '', riders = 0, blocks = 0;
    const plain = new Array(7);
    for (const pair of pairs) {
      const cards = await city.cardPoses(...pair);
      for (const [picture, since] of pair.entries()) {
        const card = cards[picture];
        for (const id of ids) {
          const body = fall.bodies.get(id);
          const piece = pieces.list[id];
          fall.poseAt(id, since, plain);
          const k = id * 8;
          // A turn and its negative are the same turn.
          const side = plain[3] * card[k + 4] + plain[4] * card[k + 5] + plain[5] * card[k + 6] + plain[6] * card[k + 7] < 0 ? -1 : 1;
          const host = body.host ?? null;
          const front = piece?.kind === 'glass' ? Math.min(piece.falls, host === null ? Infinity : pieces.list[host].falls) : Infinity;
          const offs = [0, 1, 2].map((n) => Math.abs(plain[n] - body.home[n] - card[k + n]))
            .concat([0, 1, 2, 3].map((n) => Math.abs(plain[3 + n] - side * card[k + 4 + n])), Math.abs((since > front ? 1 : 0) - card[k + 3]));
          const off = Math.max(...offs);
          if (!(off <= most)) {
            most = off;
            worst = `${piece ? `${piece.kind} ${id} of house ${piece.building}` : `block ${id}`} at ${since} s, picture ${picture}: [${plain.map((v, n) => (n < 3 ? v - body.home[n] : v).toFixed(4))}] plain, [${[...card.subarray(k, k + 8)].map((v) => v.toFixed(4))}] on the card`;
          }
        }
      }
    }
    for (const id of ids) {
      if (!pieces.list[id]) blocks++;
      else if ((fall.bodies.get(id).host ?? null) !== null) riders++;
    }
    return { most, worst, asked: ids.length, riders, blocks };
  }, [PAIRS, EVERY]);
  if (!got) report('falling', false, 'the page has no baked fall, so no house falls: run npm run bake, and see the console error');
  else {
    const { most, worst, asked, riders, blocks } = got;
    const same = asked > 1000 && riders > 100 && blocks > 100 && most < OFF;
    report('falling', same, `${asked} bodies (${riders} riders, ${blocks} blocks) at ${PAIRS.length * 2} times lie on the card within ${most.toFixed(5)} of poseAt (under ${OFF})${same ? '' : `: ${worst}; make passOf in src/damage/fall-nodes.js the same as poseAt in src/damage/fall-file.js`}`);
  }
  await pouring(page);
}

// A place of the card is up to some hundreds of metres in single precision.
const LUMPS_OFF = 0.002;

async function pouring(page) {
  const { most, worst, asked, hidden } = await page.evaluate(async ([times, every]) => {
    const { city, renderer } = window.__meteor;
    let most = 0, worst = '', asked = 0, hidden = 0;
    for (const since of times) {
      const { card, plain } = await city.rubble.cardLumps(renderer, since, every);
      asked = plain.length;
      plain.forEach((one, i) => {
        // The card puts a lump that has not let go out of sight and says so in the fourth number.
        if (!one || card[i * 8 + 3] !== 1) {
          if (Boolean(one) !== (card[i * 8 + 3] === 1)) {
            most = Infinity;
            worst = `lump ${i} at ${since} s is ${one ? 'seen' : 'hidden'} plain and ${one ? 'hidden' : 'seen'} on the card`;
          } else hidden++;
          return;
        }
        for (let k = 0; k < 7; k++) {
          const off = Math.abs(one[k] - card[i * 8 + (k < 3 ? k : k + 1)]);
          if (!(off <= most)) {
            most = off;
            worst = `lump ${i} at ${since} s, number ${k}: ${one[k]} plain, ${card[i * 8 + (k < 3 ? k : k + 1)]} on the card`;
          }
        }
      });
    }
    return { most, worst, asked, hidden };
  }, [TIMES, EVERY_LUMP]);
  const same = asked > 1000 && hidden > 0 && most < LUMPS_OFF;
  report('pouring', same, `${asked} lumps at ${TIMES.length} times lie on the card within ${most.toFixed(5)} of lumpAt (under ${LUMPS_OFF})${same ? '' : `: ${worst}; make lumpPath in src/materials/rubble.js the same as lumpAt in src/damage/pouring.js`}`);
}
