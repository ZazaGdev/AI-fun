export const SCALES = [1, 0.85, 0.72, 0.6, 0.5];
const TOO_SLOW = 0.018;
const WATCHED = 90;
const HITCHES = 5;
// Fewer pictures are enough on a card so slow that ninety of them would take half a minute.
const LONGEST = 5;
const FEWEST = 12;
const CALM = 30;
const PROVEN = 10;

export function createScaler() {
  let step = 0;
  let limit = TOO_SLOW;
  let before = 0;
  let times = [];
  let sum = 0;
  let calm = 0;
  let wait = CALM;
  let raised = false;
  let good = 0;
  const go = (to) => {
    step = to;
    calm = 0;
    return true;
  };
  return {
    get scale() { return SCALES[step]; },
    took(seconds) {
      // A wait of a second or more says nothing of the card: a frame scrolled out of view draws nothing.
      if (seconds <= 0 || seconds >= 1) return false;
      times.push(seconds);
      sum += seconds;
      if (times.length < WATCHED && (sum < LONGEST || times.length < FEWEST)) return false;
      const many = times.length;
      const slow = times.filter((one) => one > limit).length;
      // The longest are left out, because a hidden tab coming back is one long picture on any card.
      const hitches = Math.ceil((many * HITCHES) / WATCHED);
      const kept = times.sort((a, b) => a - b).slice(0, many - hitches);
      const usual = kept.reduce((all, one) => all + one, 0) / kept.length;
      times = [];
      sum = 0;
      // A screen of 50 Hz is never faster than 20 ms, so fewer pixels that win no time are given back.
      if (before && usual > before * 0.93) {
        limit = Math.max(limit, before * 1.15);
        before = 0;
        return go(step - 1);
      }
      before = 0;
      if (slow > many * 0.6 && step < SCALES.length - 1) {
        before = usual;
        if (raised) wait *= 4;
        raised = false;
        return go(step + 1);
      }
      // Within the limit and not far below it, because a screen of 60 Hz is never faster than 16.7 ms.
      const held = slow <= hitches;
      good = raised && held ? good + 1 : 0;
      // A step up that lasted was right, so the next slow spell is not taken for a card too weak for it.
      if (good >= PROVEN) {
        raised = false;
        wait = CALM;
      }
      calm = step > 0 && held ? calm + 1 : 0;
      if (calm < wait) return false;
      raised = true;
      good = 0;
      return go(step - 1);
    },
  };
}
