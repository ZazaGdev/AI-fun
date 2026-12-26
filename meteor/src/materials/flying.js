import { Fn, attribute, cos, cross, dot, exp, float, max, normalLocal, positionGeometry, positionPrevious, select, sin, smoothstep, varying, vec3 } from 'three/tsl';
import { CRATER } from '../blast/crater.js';
import { GRAVITY } from '../blast/jets.js';

export function pathAt(from, speed, drag, tau) {
  const way = float(1).sub(exp(drag.mul(tau).negate())).div(drag);
  const fall = float(GRAVITY).div(drag);
  return from.add(speed.mul(way)).add(vec3(0, fall.mul(way).sub(fall.mul(tau)), 0));
}

// From the exact time since the hit and not by steps, so that pause, pace, restart and jumps need nothing of their own.
// blast/thrown.js holds a copy because the tests cannot run a shader: change both together.
export function createFlying(strike) {
  const [from, speed, spin] = ['flyFrom', 'flySpeed', 'flySpin'].map((name) => attribute(name, 'vec4'));
  const flies = speed.w.greaterThan(0);
  const rim = spin.w.lessThan(0);
  const drag = max(speed.w, 1e-3);
  const lands = spin.w;
  const appears = select(rim, float(0), from.w);

  const flightAt = (tau) => pathAt(from.xyz, speed.xyz, drag, tau);
  const grown = (since) => since.div(CRATER.grown).clamp(0, 1);
  const turnOf = (since) => select(flies, spin.xyz.mul(max(lands.sub(since), 0).negate()),
    select(rim, spin.xyz.mul(float(1).sub(grown(since)).pow(3)), vec3(0)));
  const rotated = (v, turn) => {
    const angle = turn.length();
    const axis = turn.div(max(angle, 1e-6));
    return v.mul(cos(angle)).add(cross(axis, v).mul(sin(angle))).add(axis.mul(dot(axis, v).mul(float(1).sub(cos(angle)))));
  };

  const at = (since) => {
    const pos = positionGeometry;
    const time = max(since, appears);
    const long = lands.sub(from.w);
    const flying = flightAt(time.sub(from.w).clamp(0, max(long, 0))).add(rotated(pos.sub(flightAt(long)), turnOf(time)));
    const k = grown(time);
    const high = from.w;
    const rising = float(1).sub(float(1).sub(k).pow(3)).mul(select(high.greaterThan(0), sin(k.mul(Math.PI)).mul(0.3).add(1), float(1)));
    const folded = from.xyz.add(rotated(pos.sub(from.xyz), turnOf(time))).add(vec3(0, high.mul(rising.sub(1)), 0));
    // Up out of the ground over a moment, or the earth round a piece is there from one picture to the next.
    const skirted = pos.sub(vec3(0, float(1).sub(smoothstep(from.w, from.w.add(0.25), time)).mul(0.3), 0));
    const moved = select(flies, select(time.greaterThanEqual(lands), pos, flying), select(rim, folded, skirted));
    // Put out of sight and not switched off, so that its shader is built at the start and the hit does not stop the picture.
    return select(since.greaterThanEqual(appears), moved, vec3(pos.x, -900, pos.z));
  };

  const position = Fn((_, builder) => {
    // Held at the first moment it is seen, or a piece that has just appeared would be said to have flown up from below the town.
    if (builder.needsPreviousData()) positionPrevious.assign(at(max(strike.was, appears)));
    normalLocal.assign(rotated(attribute('normal', 'vec3'), turnOf(strike.since)));
    return at(strike.since);
  })();

  const turn = varying(turnOf(strike.since));
  return {
    position,
    turned: (v) => rotated(v, turn),
    down: varying(select(flies, smoothstep(lands.sub(0.3), lands.add(1.5), strike.since), float(1))),
  };
}
