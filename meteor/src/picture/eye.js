import { HIT_AT, STEP, ease, lightAt } from '../event/script.js';

const SUN = 11;
const FROM = HIT_AT - 10;
const TO = HIT_AT + 9;
// Below one, so that the eye never catches up and the light still feels violent.
const ADAPTS = 0.6;
const CLOSING = 0.1;
const OPENING = 2;
const OPENING_AFTER = 0.18;

const table = [0];
for (let step = 1; step <= Math.ceil((TO - FROM) / STEP); step++) {
  const time = FROM + step * STEP;
  // After the hit the eye stays open enough for the sunlit town: the dome may blind, the town may not go black.
  const target = time > HIT_AT ? lightAt(time) * 0.3 : lightAt(time);
  const before = table[step - 1];
  const tau = target > before ? CLOSING : time > HIT_AT ? OPENING_AFTER : OPENING;
  table.push(before + (target - before) * (1 - Math.exp(-STEP / tau)));
}

function adaptedAt(time) {
  if (time <= FROM || time >= TO) return 0;
  const at = (time - FROM) / STEP;
  const k = Math.min(table.length - 2, Math.floor(at));
  return (table[k] + (table[k + 1] - table[k]) * (at - k)) * (1 - ease(TO - 2, TO, time));
}

export const exposureAt = (time, reach = 1) => (1 + (adaptedAt(time) * reach) / SUN) ** -ADAPTS;

export const flashAt = (time) => (time < HIT_AT ? 0 : 0.97 * (1 - ease(HIT_AT + 0.045, HIT_AT + 0.11, time)));
