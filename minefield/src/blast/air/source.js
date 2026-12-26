import { If, Loop, atan, clamp, exp, float, int, instancedArray, length, max, min, mix, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { SOIL } from '../../field/layout.js';
import { GRAVITY } from '../script.js';
import { CELL, EMIT_FOR, FINGERS, MOST_BLASTS, PER_BLAST, SMOKE_FOR, STEP, TRAILS, TRAIL_FOR, writeBlast } from './grid.js';

const REACH = 3;
const PUSH = 3.6;

export function createSource() {
  const data = instancedArray(new Float32Array(MOST_BLASTS * PER_BLAST * 4), 'vec4');
  const list = data.toReadOnly();
  const count = uniform(0, 'int');
  const since = uniform(0);
  const written = new Array(MOST_BLASTS).fill(null);

  const flight = (start, velocity, drag, age) => {
    const kept = exp(age.mul(drag).negate());
    const share = kept.oneMinus().div(drag);
    const terminal = float(-GRAVITY).div(drag);
    return start.add(vec3(velocity.x.mul(share), terminal.mul(age).add(velocity.y.sub(terminal).mul(share)), velocity.z.mul(share)));
  };
  const speedAt = (velocity, drag, age) => {
    const kept = exp(age.mul(drag).negate());
    return velocity.mul(kept).add(vec3(0, float(-GRAVITY).div(drag).mul(kept.oneMinus()), 0));
  };
  // Along the whole way of the last steps, because a dot at its end would leave a string of beads.
  const near = (p, from, to, radius) => {
    const way = to.sub(from);
    const t = clamp(p.sub(from).dot(way).div(way.dot(way).max(1e-5)), 0, 1);
    return smoothstep(radius, radius.mul(0.35), length(p.sub(from.add(way.mul(t)))));
  };

  function eachBlast(p, body) {
    Loop(MOST_BLASTS, ({ i }) => {
      If(i.lessThan(count), () => {
        const base = i.mul(PER_BLAST).toVar();
        const one = list.element(base).toVar();
        const age = since.sub(one.z).toVar();
        const off = p.xz.sub(one.xy).toVar();
        If(age.greaterThan(0).and(age.lessThan(SMOKE_FOR)).and(length(off).lessThan(REACH)), () => {
          body({ base, one, age, off, mouth: vec3(one.x, SOIL + 0.05, one.y) });
        });
      });
    });
  }

  const eachFinger = (base, age, mouth, body) => {
    Loop(FINGERS, ({ i }) => {
      const at = base.add(1).add(int(i).mul(2)).toVar();
      const a = list.element(at).toVar();
      const b = list.element(at.add(1)).toVar();
      If(b.x.greaterThan(0), () => {
        const head = flight(mouth, a.xyz, a.w, age).toVar();
        const tail = flight(mouth, a.xyz, a.w, age.sub(STEP * 2).max(0)).toVar();
        body({ head, tail, velocity: speedAt(a.xyz, a.w, age), width: b.x });
      });
    });
  };

  const ringOf = (p, one, age, off) => {
    const around = atan(off.y, off.x.add(1e-5));
    const turn = one.x.mul(12.9).add(one.y.mul(7.3));
    const uneven = sin(around.mul(3).add(turn)).mul(0.3).add(sin(around.mul(7).add(turn.mul(2.7))).mul(0.25)).add(0.75).toVar();
    const far = length(off).toVar();
    const radius = age.mul(PUSH).mul(uneven.mul(0.35).add(0.72)).add(0.25);
    const low = smoothstep(0.34, 0.08, p.y.sub(SOIL));
    const w = smoothstep(0.24, 0.05, far.sub(radius).abs()).mul(low);
    return { w, uneven, out: off.div(far.max(0.05)) };
  };

  return {
    list,
    count,
    since,
    velocity(p, v) {
      eachBlast(p, ({ base, one, age, off, mouth }) => {
        const emitting = smoothstep(EMIT_FOR, EMIT_FOR * 0.6, age);
        If(age.lessThan(EMIT_FOR), () => {
          const { w, uneven, out } = ringOf(p, one, age, off);
          const push = vec3(out.x, 0.28, out.y).mul(uneven.mul(2).add(2.4)).mul(one.w);
          v.assign(mix(v, push, w.mul(0.85).mul(emitting)));
          eachFinger(base, age, mouth, ({ head, tail, velocity, width }) => {
            const hit = near(p, tail, head, width.mul(0.6).add(CELL * 1.1));
            v.assign(mix(v, velocity, hit.mul(0.92)));
          });
          const heart = smoothstep(0.34, 0.1, length(p.sub(mouth))).mul(smoothstep(0.1, 0.03, age));
          v.assign(mix(v, vec3(0, 4.5, 0), heart.mul(0.8)));
        });
        const chimney = smoothstep(0.24, 0.08, length(p.sub(mouth.add(vec3(0, 0.08, 0))))).mul(smoothstep(SMOKE_FOR, 0.4, age));
        v.y.assign(mix(v.y, max(v.y, 0.7), chimney));
      });
    },
    matter(p, m) {
      eachBlast(p, ({ base, one, age, off, mouth }) => {
        If(age.lessThan(EMIT_FOR), () => {
          const { w, uneven } = ringOf(p, one, age, off);
          const emitting = smoothstep(EMIT_FOR, EMIT_FOR * 0.6, age);
          m.x.assign(max(m.x, w.mul(uneven.mul(uneven)).mul(0.85).mul(emitting)));
          m.z.assign(max(m.z, w.mul(0.12).mul(emitting)));
          eachFinger(base, age, mouth, ({ head, tail, width }) => {
            const hit = near(p, tail, head, width.mul(0.55).add(CELL)).toVar();
            const thinner = age.div(EMIT_FOR).mul(0.6).oneMinus();
            m.y.assign(max(m.y, hit.mul(width.mul(7).add(0.7)).mul(thinner)));
            m.x.assign(max(m.x, hit.mul(0.9).mul(thinner)));
          });
          const heart = smoothstep(0.32, 0.1, length(p.sub(mouth))).mul(smoothstep(0.1, 0.03, age));
          m.y.assign(max(m.y, heart.mul(1.4)));
          m.x.assign(max(m.x, heart.mul(1.3)));
          m.w.assign(max(m.w, heart));
        });
        const core = smoothstep(0.2, 0.06, length(p.sub(mouth.add(vec3(0, 0.05, 0))))).mul(smoothstep(SMOKE_FOR, 0.2, age));
        m.z.assign(max(m.z, core.mul(0.8)));
        m.y.assign(max(m.y, core.mul(0.5)));
        If(age.lessThan(TRAIL_FOR), () => {
          Loop(TRAILS, ({ i }) => {
            const at = base.add(1 + 2 * FINGERS).add(int(i).mul(2)).toVar();
            const a = list.element(at).toVar();
            const b = list.element(at.add(1)).toVar();
            const flown = since.sub(a.w).toVar();
            If(b.w.greaterThan(0).and(flown.greaterThan(0)).and(flown.lessThan(TRAIL_FOR)), () => {
              const head = flight(a.xyz, b.xyz, b.w, flown);
              const tail = flight(a.xyz, b.xyz, b.w, max(flown.sub(STEP * 2), 0));
              const hit = near(p, tail, head, float(CELL * 0.9));
              m.x.assign(max(m.x, min(hit.mul(0.3), 0.3).mul(flown.div(TRAIL_FOR).oneMinus())));
            });
          });
        });
      });
    },
    // Because the blasts of one loss stay the same, each is written once, when it is due.
    write(blasts, now, trailsOf) {
      let changed = false;
      blasts.slice(0, MOST_BLASTS).forEach((blast, slot) => {
        if (written[slot] === blast || now < blast.at) return;
        written[slot] = blast;
        writeBlast(data.value.array, slot, blast, blasts[0].at, trailsOf(slot));
        changed = true;
      });
      if (changed) data.value.needsUpdate = true;
      let due = 0;
      while (due < MOST_BLASTS && written[due] && written[due] === blasts[due]) due++;
      count.value = due;
    },
    reset() {
      written.fill(null);
      count.value = 0;
    },
  };
}
