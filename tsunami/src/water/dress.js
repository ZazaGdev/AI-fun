import { FloatType, HalfFloatType, StorageBufferAttribute } from 'three/webgpu';
import {
  Fn, If, cos, dot, exp, float, globalId, int, ivec2, length, max, min, mix, select, sin, smoothstep, storage, texture, textureLoad, textureStore, uniform, uvec2, vec2, vec4,
} from 'three/tsl';
import { STEP } from '../event/script.js';
import { NOTHING, createDrawn, field } from './drawn.js';
import { brokenAt } from './shape.js';

/** Seconds after which the coordinates carried by the flow start again, so that they never stretch without end. */
export const CARRY = 1.4;
const BEAT = 8;
const UNEVEN = 0.12;

export function createDress(renderer, solver, solid, bodies, tumbling) {
  const { nx, nz, dx, x0, z0, state } = solver;
  const make = (type) => [field(nx, nz, type), field(nx, nz, type)];
  const [fields, fieldsNext] = make(HalfFloatType);
  const [carry, carryNext] = make(FloatType);
  const [marks, marksNext] = make(HalfFloatType);
  const [flow, flowNext] = make(FloatType);
  const groups = (n) => Math.ceil(n / 8);
  const whole = [groups(nx), groups(nz)];
  const clear = uniform(0);
  const fresh = uniform(vec2(1, 1));
  const beat = uniform(0);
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
    const tumbles = texture(tumbling, vec2(float(i), float(j)).add(0.5).div(vec2(nx, nz)), 0).x.toVar();
    const shear = length(vec4(speedOf(e).sub(speedOf(w)), speedOf(s).sub(speedOf(n)))).div(2 * dx);
    const atWall = select(isWall(e).or(isWall(w)).or(isWall(s)).or(isWall(n)), 1, 0);

    const size = vec2(nx, nz);
    const from = vec2(float(i), float(j)).add(0.5).sub(u.mul(STEP / dx)).div(size).toVar();
    const x = float(i).add(0.5).mul(dx).add(x0);
    const z = float(j).add(0.5).mul(dx).add(z0);
    // Eddies that travel with the water tear foam apart, because a patch that is only carried along keeps the straight edges of what
    // made it. The speed of an eddy is the slope of one pattern turned by a right angle, so it gathers water nowhere.
    const drift = texture(carry, from, 0).toVar();
    const q = vec2(x, z).add(drift.xy).toVar();
    const [a1, b1] = [q.x.mul(0.74).add(q.y.mul(0.41)), q.y.mul(0.83).sub(q.x.mul(0.36)).add(1.7)].map((v) => v.toVar());
    const [a2, b2] = [q.x.mul(1.9).sub(q.y.mul(1.27)).add(0.6), q.y.mul(1.61).add(q.x.mul(1.13))].map((v) => v.toVar());
    const eddy = vec2(sin(a1).mul(cos(b1)).add(sin(a2).mul(cos(b2)).mul(0.6)), cos(a1).mul(sin(b1)).negate().sub(cos(a2).mul(sin(b2)).mul(0.6))).toVar();
    const patchy = sin(a1.add(b2.mul(0.5))).mul(sin(b1.sub(a2.mul(0.4)))).mul(0.5).add(0.5).toVar();
    const torn = smoothstep(0.1, 0.6, texture(fields, from, 0).z).mul(min(speed.mul(0.16), 2.2)).toVar();
    const foamFrom = from.sub(eddy.mul(torn).mul(STEP / dx).div(size)).toVar();
    const old = texture(fields, foamFrom, 0).toVar();
    const step = vec2(1 / nx, 1 / nz);
    const near = texture(fields, from.add(step.mul(vec2(1.5, 0.5))), 0).add(texture(fields, from.sub(step.mul(vec2(1.5, 0.5))), 0))
      .add(texture(fields, from.add(step.mul(vec2(-0.5, 1.5))), 0)).add(texture(fields, from.sub(step.mul(vec2(-0.5, 1.5))), 0)).mul(0.25);
    const spread = min(0.12, speed.mul(0.004).add(old.z.mul(0.02)));
    old.assign(mix(old, near, vec4(spread, spread.mul(2), spread.mul(2), 0)));

    const rough = smoothstep(2, 9, speed).mul(smoothstep(0.02, 0.3, h));
    const stirred = bodies.at(j.clamp(0, nz - 1).mul(nx).add(i.clamp(0, nx - 1))).toVar();
    const churn = breaking.mul(9).add(tumbles.mul(6)).add(stirred.mul(4)).add(smoothstep(0.5, 3, shear).mul(1.3)).add(atWall.mul(smoothstep(0.5, 5, speed)).mul(2.5)).add(rough.mul(0.35));
    const turbulence = old.z.add(churn.mul(STEP).mul(float(1.15).sub(old.z).max(0))).mul(exp(float(-STEP).div(mix(2.4, 7, smoothstep(0.6, 4, speed)))));
    const made = stirred.mul(patchy.mul(1.3).add(0.35)).mul(3.2).add(breaking.mul(brokenAt(vec2(x, z)).mul(4.6).add(0.15))).add(smoothstep(0.8, 4, shear).mul(0.8)).add(atWall.mul(smoothstep(0.6, 4, speed)).mul(patchy.mul(1.1).add(0.3))).add(smoothstep(0.35, 0.9, old.z).mul(0.12));
    const bed = sin(x.mul(0.31).add(z.mul(0.93)).add(sin(z.mul(0.37)).mul(1.9))).mul(sin(z.mul(0.61).sub(x.mul(0.23)).add(sin(x.mul(0.19).add(2)).mul(2.3)))).toVar();
    // Up to a share of its own and not up to full, because a step that tumbles for seconds turned into one white sheet like snow.
    const share = smoothstep(0.35, 0.95, patchy).mul(0.52).add(smoothstep(0.1, 0.8, bed).mul(0.28));
    const rolled = tumbles.mul(2.6).mul(max(0, share.sub(old.x)));
    const life = mix(4, 6.5, smoothstep(0.4, 3, speed));
    // On land foam comes from places that stand still, because the current then draws it out into streaks of its own length, and thin
    // foam goes faster than thick, because otherwise all of it blends into one even veil over the whole flood.
    const inland = smoothstep(4, 30, x).toVar();
    const torrent = smoothstep(1.5, 8, speed).mul(smoothstep(0.1, 0.5, h));
    const boils = smoothstep(0.5, 0.9, bed.abs()).mul(2).add(smoothstep(0.7, 0.95, patchy)).mul(smoothstep(-0.35, 0.6, sin(x.mul(0.083).add(z.mul(0.05))).mul(sin(z.mul(0.137).sub(x.mul(0.03)).add(1))))).mul(torrent).mul(smoothstep(0.2, 0.7, old.z));
    const madeInland = stirred.mul(patchy.mul(1.3).add(0.35)).mul(3.2).add(breaking.mul(patchy.mul(1.5).add(smoothstep(-0.2, 0.6, bed).mul(4)).add(0.6))).add(smoothstep(0.8, 4, shear).mul(patchy).mul(1.4)).add(atWall.mul(smoothstep(0.6, 4, speed)).mul(patchy.mul(1.4).add(0.5))).add(boils).add(smoothstep(0.3, 0.9, length(slope)).mul(tumbles.oneMinus()).mul(torrent).mul(patchy.mul(2.4).add(0.3)));
    const fading = mix(float(1).div(life), mix(1, mix(0.4, 0.9, tumbles), smoothstep(0, 0.7, old.x)), inland);
    const foam = old.x.add(mix(made, madeInland, inland).mul(float(1).sub(old.x).max(0)).add(rolled).mul(STEP)).mul(exp(fading.mul(-STEP)));
    const stir = smoothstep(1.6, 6, speed).mul(smoothstep(-130, -15, x).mul(0.9).add(0.03)).mul(float(1.4).div(max(h, 0.7))).add(smoothstep(-20, 70, x).mul(smoothstep(0.7, 2, speed)).mul(0.6));
    const mud = old.y.add(stir.mul(STEP).mul(float(1).sub(old.y).max(0)).mul(1.6)).mul(exp(float(-STEP).div(220))).toVar();
    mud.assign(max(mud, smoothstep(12, 34, x)));
    const front = max(breaking, old.w.mul(Math.exp(-STEP / 0.7)));
    // Chosen and not multiplied, because a negative number times 0 is -0 and then a restart differs from the first start.
    const kept = (value) => select(clear.greaterThan(0.5), vec4(0), value);
    const next = select(wet, vec4(foam, mud, turbulence, front), vec4(old.x.mul(0.96), old.y, old.z.mul(0.9), old.w.mul(0.9)));
    const cellAt = uvec2(globalId.xy);
    textureStore(fieldsNext, cellAt, kept(next)).toWriteOnly();

    const moved = drift.sub(vec4(u, u).mul(STEP));
    textureStore(carryNext, cellAt, kept(select(vec4(fresh.xx, fresh.yy).greaterThan(0.5), moved, vec4(0)))).toWriteOnly();

    const was = textureLoad(marks, ivec2(i, j)).toVar();
    // Slow changes come in one larger step out of BEAT, because the change of a single step is below the last digit of a
    // half float: the mark stopped up to half a metre under the water in the upper town, and streets never dried.
    const slow = (seconds) => mix(1, Math.exp((-STEP * BEAT) / seconds), beat);
    // Rises over about two seconds, because a splash of one moment leaves no tide mark.
    const reached = max(was.x, level.sub(1.2));
    const risen = select(h.greaterThan(0.08).and(level.greaterThan(was.x)), mix(reached, level, beat.mul((STEP * BEAT) / 2)), was.x).toVar();
    // Evened out where it is steeper than UNEVEN, because a splash lifts one cell metres over the next and a wall then shows its mark in
    // stairs as wide as a cell. Only while there is water, so that a mark which has dried stays where it is.
    const pull = float(0).toVar();
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b], k) => {
      const next = textureLoad(marks, ivec2(i.add(a).clamp(0, nx - 1), j.add(b).clamp(0, nz - 1))).x.sub(risen).toVar();
      const joined = next.greaterThan(-9).and(around[k].w.sub(me.w).abs().lessThan(1.5));
      pull.addAssign(select(joined, next.sub(next.clamp(-UNEVEN, UNEVEN)), 0));
    });
    const highest = select(risen.greaterThan(-10).and(h.greaterThan(0.08)), risen.add(pull.mul(0.2)), risen);
    const wetness = select(h.greaterThan(0.015), 1, was.y.mul(slow(38)));
    const silt = was.z.add(select(wet, old.y.mul(beat).mul(STEP * BEAT).mul(0.09).mul(smoothstep(6, 0.8, speed).mul(0.8).add(0.2)), 0)).min(1);
    const scum = max(was.w.mul(slow(25)), select(h.lessThan(0.12).and(wet), old.x, 0));
    textureStore(marksNext, cellAt, mix(vec4(highest, wetness, silt, scum), vec4(NOTHING, select(h.greaterThan(0.015), 1, 0), 0, 0), clear)).toWriteOnly();
  })().compute(whole, [8, 8]);

  const keep = Fn(() => {
    const at = ivec2(globalId.xy);
    const to = uvec2(globalId.xy);
    textureStore(fields, to, textureLoad(fieldsNext, at)).toWriteOnly();
    textureStore(carry, to, textureLoad(carryNext, at)).toWriteOnly();
    textureStore(marks, to, textureLoad(marksNext, at)).toWriteOnly();
  })().compute(whole, [8, 8]);

  const { jump, broad, passes } = createDrawn({ solver, cell, fields, solid, flow, flowNext });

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
        // Without the films on roofs, because averaged with the street they gave bodies beside a house a level high in the air.
        const roof = textureLoad(solid, ivec2(i.mul(4).add(a).clamp(0, nx - 1), j.mul(4).add(b).clamp(0, nz - 1))).x.greaterThan(0.5);
        If(c.x.greaterThan(0.02).and(roof.not()), () => {
          sum.addAssign(vec4(c.x.add(c.w), c.x, c.yz.div(max(c.x, 0.05))));
          count.addAssign(1);
        });
      }
    }
    If(i.lessThan(cx).and(j.lessThan(cz)), () => {
      coarse.element(j.mul(cx).add(i)).assign(select(count.greaterThan(0.5), sum.div(max(count, 1)), vec4(-1000, 0, 0, 0)));
    });
  })().compute([groups(cx), groups(cz)], [8, 8]);

  const mixA = uniform(0);
  const setPhase = (time) => {
    const phase = ((time / CARRY) % 1 + 1) % 1;
    mixA.value = 1 - Math.abs(2 * phase - 1);
  };

  return {
    fields, carry, marks, flow, jump, broad, tumbling, mixA, coarseAttribute, coarseSize: [cx, cz],
    step(time) {
      const period = Math.round(CARRY / STEP);
      const steps = Math.round(time / STEP) + 100 * period;
      fresh.value.set(steps % period === 0 ? 0 : 1, (steps + period / 2) % period === 0 ? 0 : 1);
      beat.value = steps % BEAT ? 0 : 1;
      setPhase(time);
      renderer.compute([dress, keep]);
    },
    show: () => renderer.compute(passes),
    thinOut: () => renderer.compute(thinOut),
    restart() {
      clear.value = 1;
      renderer.compute([dress, keep]);
      clear.value = 0;
      setPhase(0);
    },
  };
}
