import { Fn, If, Loop, cos, float, int, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { craterCount, craters } from '../field/soil.js';
import { RING_SPEED } from './script.js';

export const PRESSED = 0.12;
export const SWINGS = 0.6;
export const NEWEST = 3;
// Not shorter, otherwise blades far out in the near meadow would jump upright in the middle of their swing.
export const OVER = 1.4;
export const SINGED = 0.72;

const ringFrom = uniform(0, 'int');

export function ringStarts(blasts, gone, now) {
  let from = Math.max(0, gone - NEWEST);
  while (from < gone && now - blasts[from].at > OVER) from++;
  return from;
}

export function setRing(blasts, now) {
  ringFrom.value = ringStarts(blasts, craterCount.value, now);
}

// Sums of sines, because a hashed noise in every blade's every corner is dear.
const ragged = (at) => at.x.mul(23).add(at.y.mul(17).sin()).sin().mul(at.y.mul(29).add(at.x.mul(13).sin()).sin());

export const singeAt = Fn(([home, clock]) => {
  const sum = vec3(0).toVar();
  If(craterCount.greaterThan(0), () => {
    Loop({ start: int(0), end: craterCount, type: 'int', condition: '<' }, ({ i }) => {
      const one = craters.element(i);
      const away = home.sub(one.xy);
      const far = away.length();
      If(far.lessThan(SINGED + 0.1).and(clock.greaterThan(one.z)), () => {
        const much = smoothstep(SINGED, 0.3, far.add(ragged(home).mul(0.11))).mul(clock.sub(one.z).div(0.1).min(1));
        sum.assign(vec3(sum.xy.add(away.div(far.max(0.01)).mul(much)), sum.z.max(much)));
      });
    });
  });
  return sum;
});

export const ringAt = Fn(([home, clock]) => {
  const sum = vec4(0).toVar();
  If(ringFrom.lessThan(craterCount), () => {
    Loop({ start: ringFrom, end: craterCount, type: 'int', condition: '<' }, ({ i }) => {
      const one = craters.element(i);
      const away = home.sub(one.xy);
      const far = away.length();
      const age = clock.sub(one.z).sub(far.div(RING_SPEED));
      If(age.greaterThan(0).and(age.lessThan(PRESSED + SWINGS)), () => {
        const strength = one.w.div(far.mul(0.3).add(1));
        const after = age.sub(PRESSED).div(SWINGS).max(0);
        const swing = cos(after.mul(3 * Math.PI)).mul(after.oneMinus().mul(after.oneMinus()));
        const bend = smoothstep(0, 0.012, age).mul(swing).mul(strength);
        // Fades far less with distance than the push, otherwise the band is lost on the meadow before the front has left the picture.
        const light = smoothstep(0, 0.008, age).mul(float(1).sub(smoothstep(0.022, 0.062, age))).mul(one.w.mul(1.5).div(far.mul(0.11).add(1)));
        sum.assign(vec4(sum.xy.add(away.div(far.max(0.05)).mul(bend)), sum.z.max(light), 0));
      });
    });
  });
  return sum;
});

export const homeOfSod = (square, root) => vec2(square.mod(9).sub(4).mul(0.6), square.div(9).floor().sub(4).mul(0.6)).add(root);
