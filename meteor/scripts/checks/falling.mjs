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
}
