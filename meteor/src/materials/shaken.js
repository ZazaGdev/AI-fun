import { Fn, If, cos, dot, exp, float, floor, fract, positionGeometry, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { arrivalAt } from '../blast/blast.js';
import { HIT } from '../ground/height.js';

// `half` is half the height, because a post's geometry is written round its middle and it has to stay put at its foot.
export const SHAKEN = {
  lamp: { kind: 1, half: 3.6, top: 0.07, hz: 4.3 },
  pole: { kind: 2, half: 4.3, top: 0.05, hz: 4 },
  sign: { kind: 3, half: 1.35, top: 0.035, hz: 5.8 },
  pierLamp: { kind: 4, half: 1.8, top: 0.03, hz: 5.2 },
  wire: { kind: 5 },
};
// Kind and arrival share one number, because the table of pieces has one free. Ten seconds is more than the front takes to cross the town.
const EACH = 10;
const WIRE_SAG = 0.42;

export const shakeMark = ({ kind }, [x, , z]) => kind * EACH + arrivalAt(Math.hypot(x - HIT.x, z - HIT.z));

export function markShaken(pieces, id, as) {
  pieces.mark(id, shakeMark(as, pieces.list[id].at));
}

// Asked for the picture before as well, because without that the motion vectors are wrong and moving edges smear.
export function shaken({ strike }, nodes) {
  const push = (p, since) => Fn(() => {
    const out = p.toVar();
    const { mark, home, held } = nodes.fixed;
    // Tested from the first mark up, because an unmarked piece holds its state in this number.
    If(mark.greaterThanEqual(EACH).and(since.greaterThan(0)).and(since.lessThan(14)), () => {
      const kind = floor(mark.div(EACH)).toVar();
      const t = since.sub(mark.sub(kind.mul(EACH))).toVar();
      If(t.greaterThan(0), () => {
        const off = home.xz.sub(vec2(HIT.x, HIT.z)).toVar();
        const strength = float(520).sub(off.length()).div(400).saturate().pow(1.6).toVar();
        const way = off.normalize().toVar();
        const lot = fract(home.x.mul(0.371).add(home.z.mul(0.527))).toVar();
        for (const { kind: k, half, top, hz } of Object.values(SHAKEN).filter((one) => one.half)) {
          If(kind.equal(k), () => {
            const up = positionGeometry.y.add(half).div(half * 2).saturate();
            const swing = sin(t.mul(lot.mul(0.25).add(0.87).mul(hz * Math.PI * 2))).mul(exp(t.div(-0.45))).mul(smoothstep(2, 1.4, t));
            const moved = way.mul(swing.mul(up.mul(up)).mul(strength).mul(top));
            out.addAssign(vec3(moved.x, 0, moved.y));
          });
        }
        If(kind.equal(SHAKEN.wire.kind), () => {
          const span = held.xy.toVar();
          const along = dot(positionGeometry.xz, span).div(dot(span, span).max(1e-3));
          const slack = float(1).sub(along.mul(along)).saturate().mul(WIRE_SAG).toVar();
          const across = vec2(span.y.negate(), span.x).normalize().toVar();
          const die = exp(t.div(-2.2)).mul(smoothstep(6.5, 5, t)).mul(strength).toVar();
          const angle = sin(t.mul(lot.mul(0.2).add(0.9).mul(5.2))).mul(die).mul(dot(way, across).mul(1.5)).toVar();
          // A wire that runs toward the hit cannot swing out, so it only jumps.
          const jump = sin(t.mul(13)).mul(exp(t.mul(-1.6))).mul(die).mul(0.25);
          const out2 = across.mul(sin(angle).mul(slack));
          out.addAssign(vec3(out2.x, float(1).sub(cos(angle)).add(jump).mul(slack), out2.y));
        });
      });
    });
    return out;
  })();
  return (p, was) => push(p, was ? strike.was : strike.since);
}
