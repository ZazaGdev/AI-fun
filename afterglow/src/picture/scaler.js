export const SCALES = [1, 0.85, 0.72, 0.6, 0.5];
const TOO_SLOW = 0.018;
const WATCHED = 90;
const HITCHES = 5;
// Fewer pictures are enough on a card so slow that ninety of them would take half a minute.
const LONGEST = 5;
const FEWEST = 12;

export function createScaler() {
  let step = 0;
  let limit = TOO_SLOW;
  let before = 0;
  let times = [];
  let sum = 0;
  return {
    get scale() { return SCALES[step]; },
    took(seconds) {
      if (seconds <= 0) return false;
      times.push(seconds);
      sum += seconds;
      if (times.length < WATCHED && (sum < LONGEST || times.length < FEWEST)) return false;
      const slow = times.filter((one) => one > limit).length / times.length;
      // The longest are left out, because a hidden tab coming back is one long picture on any card.
      const hitches = Math.ceil((times.length * HITCHES) / WATCHED);
      const kept = times.sort((a, b) => a - b).slice(0, times.length - hitches);
      const usual = kept.reduce((all, one) => all + one, 0) / kept.length;
      times = [];
      sum = 0;
      // A screen of 50 Hz is never faster than 20 ms, so fewer pixels that win no time are given back.
      if (before && usual > before * 0.93) {
        limit = Math.max(limit, before * 1.15);
        before = 0;
        step--;
        return true;
      }
      before = 0;
      if (slow <= 0.6 || step >= SCALES.length - 1) return false;
      before = usual;
      step++;
      return true;
    },
  };
}
