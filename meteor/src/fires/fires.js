import { LAMP_REACH, bakeLamps } from '../city/lamps.js';
import { isRuin } from '../damage/rubble.js';
import { HIT_AT } from '../event/script.js';
import { HIT } from '../ground/height.js';
import { DARK_REACH } from '../materials/lamplight.js';
import { burnAt, createPlaces, flickerAt } from './places.js';

// Per metre of the fire's half width, against the 128 of a street lamp.
const POWER = 75;

const lightOf = (fire) => ({ x: fire.x, z: fire.z, y: fire.y + 0.5 + fire.tall * 0.35, power: POWER * fire.radius, reach: LAMP_REACH });

export function bakeFires(list, lamps, buildings, { sun } = {}) {
  const far = lamps.filter((lamp) => Math.hypot(lamp.x - HIT.x, lamp.z - HIT.z) > DARK_REACH);
  // Without the fallen houses and the houses that burn: a light inside a footprint would light nothing at all.
  const walls = buildings.filter((b) => !isRuin(b) && !list.some((fire) => fire.building === b.id));
  return bakeLamps([...list.map(lightOf), ...far], walls, { sun });
}

export function createFires({ buildings, rubble, cars, lamps, lit, sun }) {
  const list = createPlaces(buildings, rubble, cars);
  lamps.burnWith(bakeFires(list, lit, buildings, { sun }).data, list);
  let calm = false;
  return {
    list,
    get calm() { return calm; },
    /** For the page checks: no flames, no embers and a light that holds still; the smoke stays. */
    still(value) {
      calm = value;
    },
    update(time) {
      const since = time - HIT_AT;
      lamps.burn(since, list.map((fire) => burnAt(fire, since) * (calm ? 1 : flickerAt(fire, since))));
    },
  };
}
