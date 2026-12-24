import { HalfFloatType, StorageBufferAttribute } from 'three/webgpu';
import { Fn, If, dot, float, globalId, int, length, max, min, select, smoothstep, storage, textureStore, uvec2, vec2, vec4 } from 'three/tsl';
import { STEP } from '../event/script.js';
import { field } from './drawn.js';

const ROUNDS = 8;
/** In depths of the water, because in a flume the tumbling part of a step is about five times as long as the water behind it is deep. */
const REACH = 1.3;

/**
 * Mixes momentum where water is pressed together, because shallow water has no width for a step: where fast water runs into deep
 * water it stands as a wall one cell wide, while real water tumbles over many metres and brakes itself by that.
 */
export function createRoller(renderer, { solver }) {
  const { nx, nz, dx, x0, state, wetFor } = solver;
  const [w, h] = [nx / 2, nz / 2];
  const wide = 2 * dx;
  const make = () => storage(new StorageBufferAttribute(new Float32Array(w * h * 4), 4), 'vec4', w * h);
  const [still, now, next] = [make(), make(), make()];
  const tumbling = field(w, h, HalfFloatType);
  // More than this in one round would throw momentum to and fro between two cells.
  const most = (0.22 * wide * wide * ROUNDS) / STEP;
  const at = (i, j) => j.clamp(0, h - 1).mul(w).add(i.clamp(0, w - 1));
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const groups = [Math.ceil(w / 8), Math.ceil(h / 8)];
  const over = (body) => Fn(() => {
    const [i, j] = [int(globalId.x), int(globalId.y)];
    If(i.lessThan(w).and(j.lessThan(h)), () => body(i, j));
  })().compute(groups, [8, 8]);

  const gather = over((i, j) => {
    const sum = vec4(0).toVar();
    const wet = float(0).toVar();
    const bare = float(0).toVar();
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const c = state.element(j.mul(2).add(b).mul(nx).add(i.mul(2).add(a))).toVar();
      bare.addAssign(c.w.mul(0.25));
      If(c.x.greaterThan(0.05), () => {
        sum.addAssign(vec4(c.yz, c.x, c.w));
        wet.addAssign(1);
      });
    }
    const mean = sum.div(max(wet, 1)).toVar();
    still.element(at(i, j)).assign(select(wet.greaterThan(0.5), vec4(mean.xy.div(max(mean.z, 0.05)), mean.z, mean.w), vec4(0, 0, 0, bare)));
  });

  const slopeAt = (i, j) => {
    const me = still.element(at(i, j)).toVar();
    const around = sides.map(([a, b]) => still.element(at(i.add(a), j.add(b))).toVar());
    const level = me.z.add(me.w);
    const [e, west, s, n] = around.map((one) => select(one.z.greaterThan(0.05), one.z.add(one.w), level));
    return { me, level, around, slope: vec2(e.sub(west), s.sub(n)).div(2 * wide).toVar() };
  };

  const press = over((i, j) => {
    const { me, level, around: [e, west, s, n], slope } = slopeAt(i, j);
    const along = (one, k) => select(one.z.greaterThan(0.05), [one.x, one.y][k], select(one.w.greaterThan(level), 0, [me.x, me.y][k]));
    const pressed = along(west, 0).sub(along(e, 0)).add(along(n, 1)).sub(along(s, 1)).div(2 * wide).max(0);
    const x = float(i).add(0.5).mul(wide).add(x0);
    // Not in the wave that runs in through the bay, which breaks forward and has a shape of its own.
    const upwards = dot(slope, me.xy).div(length(me.xy).max(0.5));
    const thrownBack = smoothstep(0.02, 0.1, max(slope.x, upwards));
    const old = smoothstep(0.15, 0.6, wetFor.element(j.mul(2).mul(nx).add(i.mul(2))));
    const share = max(thrownBack, smoothstep(44, 58, x)).mul(old);
    const reach = me.z.mul(REACH);
    const breaks = pressed.mul(share).mul(smoothstep(0.3, 1.2, me.z)).toVar();
    now.element(at(i, j)).assign(select(me.z.greaterThan(0.05), vec4(me.xy, min(most, reach.mul(reach).mul(pressed).mul(share)), breaks), vec4(0)));
  });

  const mix = (from, to) => over((i, j) => {
    const mine = still.element(at(i, j)).toVar();
    const me = from.element(at(i, j)).toVar();
    const change = vec2(0).toVar();
    If(mine.z.greaterThan(0.05), () => {
      for (const [a, b] of sides) {
        const [bed, other] = [still, from].map((one) => one.element(at(i.add(a), j.add(b))).toVar());
        const joined = max(0, min(mine.z.add(mine.w), bed.z.add(bed.w)).sub(max(mine.w, bed.w)));
        change.addAssign(other.xy.sub(me.xy).mul(joined.mul(me.z.add(other.z)).mul(0.5)));
      }
      change.mulAssign(float(STEP / ROUNDS / (wide * wide)).div(mine.z));
    });
    to.element(at(i, j)).assign(vec4(me.xy.add(change), me.zw));
  });

  const give = Fn(() => {
    const [i, j] = [int(globalId.x), int(globalId.y)];
    If(i.lessThan(nx).and(j.lessThan(nz)), () => {
      const k = j.mul(nx).add(i);
      const me = state.element(k).toVar();
      If(me.x.greaterThan(0.05), () => {
        const [ci, cj] = [i.div(2), j.div(2)];
        const [si, sj] = [i.mod(2).mul(2).sub(1), j.mod(2).mul(2).sub(1)];
        const sum = vec2(0).toVar();
        for (const [a, b, part] of [[0, 0, 9 / 16], [1, 0, 3 / 16], [0, 1, 3 / 16], [1, 1, 1 / 16]]) {
          const c = at(ci.add(si.mul(a)), cj.add(sj.mul(b)));
          sum.addAssign(now.element(c).xy.sub(still.element(c).xy).mul(part));
        }
        state.element(k).assign(vec4(me.x, me.yz.add(sum.mul(me.x)), me.w));
      });
    });
  })().compute([Math.ceil(nx / 8), Math.ceil(nz / 8)], [8, 8]);

  const tell = over((i, j) => {
    const { slope } = slopeAt(i, j);
    const sum = float(0).toVar();
    let all = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const share = 1 / (1 + a * a + b * b);
      all += share;
      sum.addAssign(now.element(at(i.add(a), j.add(b))).w.mul(share));
    }
    const steep = length(slope).toVar();
    const [strength, downhill] = [smoothstep(0.12, 0.6, sum.div(all)), slope.negate().div(steep.max(0.01))];
    textureStore(tumbling, uvec2(globalId.xy), vec4(strength, downhill, steep)).toWriteOnly();
  });

  const rounds = [];
  for (let k = 0; k < ROUNDS; k += 2) rounds.push(mix(now, next), mix(next, now));
  const passes = [gather, press, ...rounds, give, tell];
  return { tumbling, step: () => renderer.compute(passes), restart: () => renderer.compute([gather, press, tell]) };
}
