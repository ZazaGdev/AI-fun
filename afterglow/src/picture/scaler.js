export const SCALES = [1, 0.85, 0.72, 0.6, 0.5];
const LOOK_AT = 90;
const SLOW = 1 / 50;

// Steps the picture down when pictures come slowly for a while; it never steps up again, so it cannot swing to and fro.
export function createScaler() {
  let step = 0;
  let times = [];
  return {
    get scale() { return SCALES[step]; },
    took(seconds) {
      if (seconds > 0.25) return false;
      times.push(seconds);
      if (times.length < LOOK_AT) return false;
      const middle = times.sort((a, b) => a - b)[LOOK_AT >> 1];
      times = [];
      if (middle <= SLOW || step >= SCALES.length - 1) return false;
      step++;
      return true;
    },
  };
}
