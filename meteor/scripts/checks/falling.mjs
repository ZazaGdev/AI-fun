import { report } from './report.mjs';

// Cracked, letting go, in the air, landing and at rest.
const TIMES = [0.12, 0.4, 0.9, 1.7, 3.2, 9];
const EVERY = 7;
// Both in metres and as a quaternion; single precision on the card is good for far less than this.
const OFF = 0.004;

export async function falling(page) {
  const { most, worst, asked } = await page.evaluate(async ([times, every]) => {
    const { city, renderer } = window.__meteor;
    const { pieces } = city;
    // Taken from the page, so that no copy of the formula is written here.
    const { placeOf } = city;
    const ids = pieces.list.filter((p) => p.path).map((p) => p.id).filter((_, n) => n % every === 0);
    let most = 0;
    let worst = '';
    const plain = new Array(7);
    for (const since of times) {
      const card = await pieces.cardPlaces(renderer, ids, since);
      ids.forEach((id, i) => {
        const { at, kind, building } = pieces.list[id];
        placeOf(pieces.paths, id, at, since, plain);
        for (let k = 0; k < 7; k++) {
          const off = Math.abs(plain[k] - card[i * 8 + (k < 3 ? k : k + 1)]);
          if (!(off <= most)) {
            most = off;
            worst = `${kind} of house ${building} at ${since} s, number ${k}: ${plain[k]} plain, ${card[i * 8 + (k < 3 ? k : k + 1)]} on the card`;
          }
        }
      });
    }
    return { most, worst, asked: ids.length };
  }, [TIMES, EVERY]);
  const same = asked > 1000 && most < OFF;
  report('falling', same, `${asked} parts at ${TIMES.length} times lie on the card within ${most.toFixed(5)} of placeOf (under ${OFF})${same ? '' : `: ${worst}; make fallNodes in src/city/pieces.js the same as placeOf in src/damage/falling.js`}`);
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
  }, [TIMES, EVERY]);
  const same = asked > 1000 && hidden > 0 && most < LUMPS_OFF;
  report('pouring', same, `${asked} lumps at ${TIMES.length} times lie on the card within ${most.toFixed(5)} of lumpAt (under ${LUMPS_OFF})${same ? '' : `: ${worst}; make lumpPath in src/materials/rubble.js the same as lumpAt in src/damage/pouring.js`}`);
}
