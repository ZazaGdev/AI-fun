import { ClampToEdgeWrapping, FloatType, HalfFloatType, LinearFilter, RGBAFormat, StorageBufferAttribute, StorageTexture } from 'three/webgpu';
import {
  Fn, If, dot, exp, float, globalId, int, ivec2, length, max, min, mix, select, smoothstep, storage, texture, textureLoad, textureStore, uniform, uvec2, vec2, vec4,
} from 'three/tsl';
import { STEP } from '../event/script.js';

/** Seconds after which the coordinates carried by the flow start again, so that they never stretch without end. */
export const CARRY = 3.2;
const NOTHING = -20;
const WIDEN = 6;

function field(width, height, type) {
  const made = new StorageTexture(width, height);
  Object.assign(made, { type, format: RGBAFormat, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, magFilter: LinearFilter, minFilter: LinearFilter, generateMipmaps: false });
  return made;
}

export function createDress(renderer, solver) {
  const { nx, nz, dx, x0, z0, state } = solver;
  const make = (type) => [field(nx, nz, type), field(nx, nz, type)];
  const [fields, fieldsNext] = make(HalfFloatType);
  const [carry, carryNext] = make(FloatType);
  const [marks, marksNext] = make(HalfFloatType);
  const [flow, flowNext] = make(FloatType);
  const [jump, jumpNext] = [field(nx / 2, nz / 2, HalfFloatType), field(nx / 2, nz / 2, HalfFloatType)];
  const groups = (n) => Math.ceil(n / 8);
  const whole = [groups(nx), groups(nz)];
  const clear = uniform(0);
  const fresh = uniform(vec2(1, 1));
  const cell = (i, j) => state.element(j.clamp(0, nz - 1).mul(nx).add(i.clamp(0, nx - 1)));

  const dress = Fn(() => {
    const i = int(globalId.x);
    const j = int(globalId.y);
    const me = cell(i, j).toVar();
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => cell(i.add(a), j.add(b)).toVar());
    const h = me.x;
    const wet = h.greaterThan(0.02);
    const u = select(wet, me.yz.div(max(h, 0.05)), vec2(0)).toVar();
    const level = h.add(me.w).toVar();
    const isWall = (n) => n.w.greaterThan(level.add(0.6)).and(n.x.lessThan(0.01));
    const levelOf = (n) => select(isWall(n), level, n.x.add(n.w));
    const speedOf = (n) => select(n.x.greaterThan(0.02), n.yz.div(max(n.x, 0.05)), vec2(0));
    const [e, w, s, n] = around;
    const slope = vec2(levelOf(e).sub(levelOf(w)), levelOf(s).sub(levelOf(n))).div(2 * dx).toVar();
    const speed = length(u).toVar();
    const heading = u.div(max(speed, 0.01));
    const steep = max(0, dot(slope, heading).negate());
    const look = (metres) => cell(i.add(int(heading.x.mul(metres / dx).round())), j.add(int(heading.y.mul(metres / dx).round())));
    const [soon, later] = [look(2).toVar(), look(4.5).toVar()];
    const openAhead = select(isWall(soon).or(isWall(later)), 0, 1).mul(smoothstep(0.95, 0.6, soon.x.div(max(h, 0.1))));
    const breaking = smoothstep(0.16, 0.5, steep).mul(smoothstep(0.7, 3, speed)).mul(smoothstep(0.08, 0.35, h)).mul(openAhead).toVar();
    const shear = length(vec4(speedOf(e).sub(speedOf(w)), speedOf(s).sub(speedOf(n)))).div(2 * dx);
    const atWall = select(isWall(e).or(isWall(w)).or(isWall(s)).or(isWall(n)), 1, 0);

    const size = vec2(nx, nz);
    const from = vec2(float(i), float(j)).add(0.5).sub(u.mul(STEP / dx)).div(size).toVar();
    const old = texture(fields, from, 0).toVar();
    const step = vec2(1 / nx, 1 / nz);
    const near = texture(fields, from.add(step.mul(vec2(1.5, 0.5))), 0).add(texture(fields, from.sub(step.mul(vec2(1.5, 0.5))), 0))
      .add(texture(fields, from.add(step.mul(vec2(-0.5, 1.5))), 0)).add(texture(fields, from.sub(step.mul(vec2(-0.5, 1.5))), 0)).mul(0.25);
    const spread = min(0.12, speed.mul(0.004).add(old.z.mul(0.02)));
    old.assign(mix(old, near, vec4(spread, spread.mul(2), spread.mul(2), 0)));

    const rough = smoothstep(2, 9, speed).mul(smoothstep(0.02, 0.3, h));
    const churn = breaking.mul(9).add(smoothstep(0.5, 3, shear).mul(1.3)).add(atWall.mul(smoothstep(0.5, 5, speed)).mul(2.5)).add(rough.mul(0.35));
    const turbulence = old.z.add(churn.mul(STEP).mul(float(1.15).sub(old.z).max(0))).mul(exp(float(-STEP).div(mix(1.6, 5, smoothstep(1, 5, speed)))));
    const made = breaking.mul(5).add(smoothstep(1, 5, shear).mul(0.5)).add(atWall.mul(smoothstep(0.6, 4, speed)).mul(1)).add(smoothstep(0.35, 0.9, old.z).mul(0.07));
    const life = mix(4, 6.5, smoothstep(0.4, 3, speed));
    const foam = old.x.add(made.mul(STEP).mul(float(1).sub(old.x).max(0))).mul(exp(float(-STEP).div(life)));
    const x = float(i).add(0.5).mul(dx).add(x0);
    const stir = smoothstep(1.6, 6, speed).mul(smoothstep(-260, -70, x).mul(0.85).add(0.06)).mul(float(1.4).div(max(h, 0.7))).add(smoothstep(-20, 70, x).mul(smoothstep(0.7, 2, speed)).mul(0.6));
    const mud = old.y.add(stir.mul(STEP).mul(float(1).sub(old.y).max(0)).mul(1.6)).mul(exp(float(-STEP).div(220)));
    const front = max(breaking, old.w.mul(Math.exp(-STEP / 0.7)));
    const alive = float(1).sub(clear);
    const next = select(wet, vec4(foam, mud, turbulence, front), vec4(old.x.mul(0.96), old.y, old.z.mul(0.9), old.w.mul(0.9)));
    const cellAt = uvec2(globalId.xy);
    textureStore(fieldsNext, cellAt, next.mul(alive)).toWriteOnly();

    const moved = texture(carry, from, 0).sub(vec4(u, u).mul(STEP));
    textureStore(carryNext, cellAt, moved.mul(vec4(fresh.xx, fresh.yy)).mul(alive)).toWriteOnly();

    const was = textureLoad(marks, ivec2(i, j)).toVar();
    const highest = max(was.x, select(h.greaterThan(0.08), level, NOTHING));
    const wetness = select(h.greaterThan(0.015), 1, was.y.mul(Math.exp(-STEP / 38)));
    const silt = was.z.add(select(wet, old.y.mul(STEP).mul(0.035).mul(smoothstep(4, 0.5, speed)), 0)).min(1);
    const scum = max(was.w.mul(Math.exp(-STEP / 25)), select(h.lessThan(0.12).and(wet), old.x, 0));
    textureStore(marksNext, cellAt, mix(vec4(highest, wetness, silt, scum), vec4(NOTHING, select(h.greaterThan(0.015), 1, 0), 0, 0), clear)).toWriteOnly();
  })().compute(whole, [8, 8]);

  const keep = Fn(() => {
    const at = ivec2(globalId.xy);
    const to = uvec2(globalId.xy);
    textureStore(fields, to, textureLoad(fieldsNext, at)).toWriteOnly();
    textureStore(carry, to, textureLoad(carryNext, at)).toWriteOnly();
    textureStore(marks, to, textureLoad(marksNext, at)).toWriteOnly();
  })().compute(whole, [8, 8]);

  // The drawn level goes on into dry ground and walls, a little below the ground, so that the depth test cuts a clean line there.
  const showFlow = Fn(() => {
    const me = cell(int(globalId.x), int(globalId.y)).toVar();
    const thin = smoothstep(0.05, 0.012, me.x).mul(0.09);
    const u = me.yz.div(max(me.x, 0.05));
    const level = me.x.add(me.w).toVar();
    const mean = float(0).toVar();
    const wet = float(0).toVar();
    const walls = float(0).toVar();
    for (const [a, b] of [[13, 0], [-13, 0], [0, 13], [0, -13], [9, 9], [-9, 9], [9, -9], [-9, -9], [5, 0], [-5, 0], [0, 5], [0, -5], [18, 0], [-18, 0], [0, 18], [0, -18]]) {
      const near = cell(int(globalId.x).add(a), int(globalId.y).add(b)).toVar();
      const share = select(near.x.greaterThan(0.05), 1, 0);
      mean.addAssign(near.x.add(near.w).mul(share));
      wet.addAssign(share);
      walls.addAssign(select(near.w.greaterThan(level.add(0.3)), 1, 0));
    }
    const middle = select(wet.greaterThan(2), mean.div(max(wet, 1)), level.min(me.w.add(0.8)));
    const over = max(0, level.sub(middle).sub(0.1));
    level.subAssign(over.sub(over.div(over.add(1)).mul(0.8)).mul(smoothstep(0, 1.5, walls)));
    textureStore(flow, uvec2(globalId.xy), select(me.x.greaterThan(0.012), vec4(level.sub(thin), me.x, u), vec4(NOTHING, 0, 0, 0))).toWriteOnly();
  })().compute(whole, [8, 8]);

  const widen = (from, to) => Fn(() => {
    const i = int(globalId.x);
    const j = int(globalId.y);
    const me = textureLoad(from, ivec2(i, j)).toVar();
    If(me.x.lessThan(NOTHING + 1), () => {
      const sum = vec4(0).toVar();
      const weight = float(0).toVar();
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          if (!a && !b) continue;
          const near = textureLoad(from, ivec2(i.add(a).clamp(0, nx - 1), j.add(b).clamp(0, nz - 1))).toVar();
          const share = select(near.x.greaterThan(NOTHING + 1), a && b ? 0.7 : 1, 0);
          sum.addAssign(vec4(near.x, 0, near.zw).mul(share));
          weight.addAssign(share);
        }
      }
      If(weight.greaterThan(0), () => {
        const mean = sum.div(weight);
        me.assign(vec4(min(mean.x, cell(i, j).w.sub(0.04)), 0, mean.zw.mul(0.8)));
      });
    });
    textureStore(to, uvec2(globalId.xy), me).toWriteOnly();
  })().compute(whole, [8, 8]);

  const findJump = Fn(() => {
    const i = int(globalId.x).mul(2);
    const j = int(globalId.y).mul(2);
    const lo = float(100).toVar();
    const hi = float(NOTHING).toVar();
    const push = vec2(0).toVar();
    const most = float(0).toVar();
    const mine = cell(i, j).toVar();
    const own = mine.x.add(mine.w).toVar();
    const walls = float(0).toVar();
    for (let a = -3; a <= 3; a++) {
      for (let b = -3; b <= 3; b++) {
        if (a * a + b * b > 10) continue;
        const c = cell(i.add(a * 2), j.add(b * 2)).toVar();
        const shown = textureLoad(flow, ivec2(i.add(a * 2).clamp(0, nx - 1), j.add(b * 2).clamp(0, nz - 1))).x;
        const level = select(c.x.greaterThan(0.05), shown, c.x.add(c.w)).toVar();
        If(c.x.lessThan(0.01).and(c.w.greaterThan(own.add(0.5))), () => { walls.addAssign(1); });
        If(c.x.greaterThan(0.01).or(level.lessThan(own.add(0.5))), () => {
          lo.assign(min(lo, level));
          hi.assign(max(hi, level));
          push.addAssign(c.yz);
        });
        If(c.x.greaterThan(0.05), () => { most.assign(max(most, textureLoad(fields, ivec2(i.add(a * 2).clamp(0, nx - 1), j.add(b * 2).clamp(0, nz - 1))).w)); });
      }
    }
    const heading = push.div(max(length(push), 0.01));
    textureStore(jumpNext, uvec2(globalId.xy), vec4(min(lo, hi), hi, heading.mul(most).mul(smoothstep(9, 1, walls)))).toWriteOnly();
  })().compute([groups(nx / 2), groups(nz / 2)], [8, 8]);

  const smoothJump = Fn(() => {
    const i = int(globalId.x);
    const j = int(globalId.y);
    const sum = vec4(0).toVar();
    let all = 0;
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const share = Math.exp(-(a * a + b * b) / 3);
        all += share;
        sum.addAssign(textureLoad(jumpNext, ivec2(i.add(a).clamp(0, nx / 2 - 1), j.add(b).clamp(0, nz / 2 - 1))).mul(share));
      }
    }
    textureStore(jump, uvec2(globalId.xy), sum.div(all)).toWriteOnly();
  })().compute([groups(nx / 2), groups(nz / 2)], [8, 8]);

  const [cx, cz] = [nx / 4, nz / 4];
  const coarseAttribute = new StorageBufferAttribute(new Float32Array(cx * cz * 4), 4);
  const coarse = storage(coarseAttribute, 'vec4', cx * cz);
  const thinOut = Fn(() => {
    const i = int(globalId.x);
    const j = int(globalId.y);
    const sum = vec4(0).toVar();
    const count = float(0).toVar();
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) {
        const c = cell(i.mul(4).add(a), j.mul(4).add(b)).toVar();
        If(c.x.greaterThan(0.02), () => {
          sum.addAssign(vec4(c.x.add(c.w), c.x, c.yz.div(max(c.x, 0.05))));
          count.addAssign(1);
        });
      }
    }
    If(i.lessThan(cx).and(j.lessThan(cz)), () => {
      coarse.element(j.mul(cx).add(i)).assign(select(count.greaterThan(0.5), sum.div(max(count, 1)), vec4(-1000, 0, 0, 0)));
    });
  })().compute([groups(cx), groups(cz)], [8, 8]);

  const widening = [];
  for (let k = 0; k < WIDEN; k += 2) widening.push(widen(flow, flowNext), widen(flowNext, flow));
  const mixA = uniform(0);
  const setPhase = (time) => {
    const phase = ((time / CARRY) % 1 + 1) % 1;
    mixA.value = 1 - Math.abs(2 * phase - 1);
  };

  return {
    fields, carry, marks, flow, jump, mixA, coarseAttribute, coarseSize: [cx, cz],
    step(time) {
      const period = Math.round(CARRY / STEP);
      const steps = Math.round(time / STEP) + 100 * period;
      fresh.value.set(steps % period === 0 ? 0 : 1, (steps + period / 2) % period === 0 ? 0 : 1);
      setPhase(time);
      renderer.compute([dress, keep]);
    },
    show: () => renderer.compute([showFlow, ...widening, findJump, smoothJump, thinOut]),
    restart() {
      clear.value = 1;
      renderer.compute([dress, keep]);
      clear.value = 0;
      setPhase(0);
    },
  };
}
