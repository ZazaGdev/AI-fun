import { ClampToEdgeWrapping, HalfFloatType, LinearFilter, RGBAFormat, StorageTexture } from 'three/webgpu';
import { Fn, If, dot, float, globalId, int, ivec2, length, max, min, mix, select, smoothstep, texture, textureLoad, textureStore, uvec2, vec2, vec4 } from 'three/tsl';

export const NOTHING = -20;
const SOFT = 2.2;
export const SOFT_REACH = Math.ceil(SOFT * 2.2);
const WIDEN = 6;
const BLUR = 6;
export const STAND_UP = 0.45;
// More than a metre, because the solver takes a house as high as its parapet and the roof lies that much lower.
const UNDER_ROOF = 1.5;

export function field(width, height, type) {
  const made = new StorageTexture(width, height);
  Object.assign(made, { type, format: RGBAFormat, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, magFilter: LinearFilter, minFilter: LinearFilter, generateMipmaps: false });
  return made;
}

export function createDrawn({ solver, cell, fields, solid, flow, flowNext }) {
  const { nx, nz, dx, x0 } = solver;
  const groups = (n) => Math.ceil(n / 8);
  const whole = [groups(nx), groups(nz)];
  const [hx, hz] = [nx / 2, nz / 2];
  const halves = [groups(hx), groups(hz)];
  const [broad, broadNext] = [field(hx, hz, HalfFloatType), field(hx, hz, HalfFloatType)];
  const [jump, jumpNext] = [field(hx, hz, HalfFloatType), field(hx, hz, HalfFloatType)];
  const isSolid = (i, j) => textureLoad(solid, ivec2(i.clamp(0, nx - 1), j.clamp(0, nz - 1))).x.greaterThan(0.5);

  const gather = Fn(() => {
    const [i, j] = [int(globalId.x).mul(2), int(globalId.y).mul(2)];
    const sum = vec4(0).toVar();
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const c = cell(i.add(a), j.add(b)).toVar();
      const wall = isSolid(i.add(a), j.add(b));
      const share = select(wall.or(c.x.lessThan(0.05)), 0, 0.25);
      const bank = float(0).toVar();
      for (const [p, q] of [[1, 0], [0, 1]]) bank.addAssign(select(wall.or(isSolid(i.add(a + p), j.add(b + q))), 0, smoothstep(0.35, 0.8, cell(i.add(a + p), j.add(b + q)).w.sub(c.w).abs())));
      sum.addAssign(vec4(c.x.add(c.w).mul(share), share, select(wall, 0.25, 0), bank.min(1)));
    }
    textureStore(broad, uvec2(globalId.xy), sum).toWriteOnly();
  })().compute(halves, [8, 8]);

  const blur = (from, to, [ax, az]) => Fn(() => {
    const [i, j] = [int(globalId.x), int(globalId.y)];
    const sum = vec4(0).toVar();
    let all = 0;
    for (let k = -BLUR; k <= BLUR; k++) {
      const share = Math.exp(-(k * k) / 14);
      all += share;
      sum.addAssign(textureLoad(from, ivec2(i.add(k * ax).clamp(0, hx - 1), j.add(k * az).clamp(0, hz - 1))).mul(share));
    }
    textureStore(to, uvec2(globalId.xy), sum.div(all)).toWriteOnly();
  })().compute(halves, [8, 8]);

  // A thin film on a roof counts as dry: drawn at roof height it would stand in the flood as a block of water.
  const showFlow = Fn(() => {
    const [i, j] = [int(globalId.x), int(globalId.y)];
    const me = cell(i, j).toVar();
    const wet = me.x.greaterThan(select(isSolid(i, j), 0.3, 0.012));
    const thin = smoothstep(0.05, 0.012, me.x).mul(0.09);
    const u = me.yz.div(max(me.x, 0.05));
    const level = me.x.add(me.w).toVar();
    const uv = vec2(globalId.xy).add(0.5).div(vec2(nx, nz)).toVar();
    const around = texture(broad, uv, 0).toVar();
    const mean = select(around.y.greaterThan(0.01), around.x.div(max(around.y, 0.01)), level).toVar();
    // A wave that tops a house for a moment runs out over the roof, because at its own level it lay there as a thick block with an
    // upright end. Where the flood stands over the house on all sides the roof stays under it.
    If(isSolid(i, j).and(wet), () => {
      const sum = vec2(0).toVar();
      for (const metres of [8, 13]) for (let k = 0; k < 8; k++) {
        const [a, b] = [Math.cos, Math.sin].map((turn) => (turn((k * Math.PI) / 4) * metres) / dx);
        sum.addAssign(texture(broad, uv.add(vec2(a / nx, b / nz)), 0).xy);
      }
      const wide = select(sum.y.greaterThan(0.05), sum.x.div(max(sum.y, 0.05)), me.w.sub(UNDER_ROOF)).toVar();
      const inside = max(wide, min(mean, me.w.sub(UNDER_ROOF)));
      mean.assign(select(around.y.greaterThan(0.01), mix(inside, mean, smoothstep(0.01, 0.3, around.y)), wide));
    });
    // Evened out, because the solver lifts deep water over a step of the ground such as the sea wall within one cell. Real water
    // needs metres for it, and drawn as it is the step was a straight line across the whole flood.
    const bank = smoothstep(0.03, 0.14, around.w).mul(smoothstep(0.6, 1.4, me.x)).mul(smoothstep(0.02, 0, around.z)).toVar();
    level.assign(mix(level, mean, bank));
    const x = float(i).add(0.5).mul(dx).add(x0);
    const held = max(smoothstep(15, 55, x), smoothstep(0, 0.12, around.z)).toVar();
    const over = max(0, level.sub(mean).sub(STAND_UP / 2)).toVar();
    level.subAssign(over.sub(over.div(over.div(STAND_UP / 2).add(1))).mul(held));
    const front = textureLoad(fields, ivec2(i, j)).w;
    level.assign(mix(level, min(mean, level.add(0.15)), held.mul(0.6).mul(smoothstep(0.35, 1.2, me.x)).mul(float(1).sub(front.mul(mix(0.7, 0.2, smoothstep(15, 55, x))).saturate()))));
    textureStore(flow, uvec2(globalId.xy), select(wet, vec4(level.sub(thin), me.x, u), vec4(NOTHING, 0, 0, 0))).toWriteOnly();
  })().compute(whole, [8, 8]);

  // The drawn level goes on into dry ground and walls, a little below the ground, so that the depth test cuts a clean line there.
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

  // The solver keeps the front one or two cells wide, and it passes a cell in less than two steps, so drawn as it is its height pulses.
  const soften = (from, to, [ax, az]) => Fn(() => {
    const [i, j] = [int(globalId.x), int(globalId.y)];
    const me = textureLoad(from, ivec2(i, j)).toVar();
    // Water that stands on a house keeps its own level: mixed with the street beside it, one of the two is metres too high.
    If(me.x.greaterThan(NOTHING + 1).and(isSolid(i, j).and(me.y.greaterThan(0.01)).not()), () => {
      const sum = vec4(0).toVar();
      const weight = float(0).toVar();
      const front = float(0).toVar();
      const inWall = isSolid(i, j).toVar();
      const add = (k, open) => {
        const share = Math.exp(-(k * k) / (2 * SOFT * SOFT));
        const place = ivec2(i.add(k * ax).clamp(0, nx - 1), j.add(k * az).clamp(0, nz - 1));
        const near = textureLoad(from, place).toVar();
        const counts = select(near.x.greaterThan(NOTHING + 1), share, 0).mul(open);
        sum.addAssign(near.mul(counts));
        weight.addAssign(counts);
        front.assign(max(front, textureLoad(fields, place).w.mul(open).mul(Math.min(1, share * 1.6))));
      };
      add(0, select(inWall, 0, 1));
      // Seen from open water nothing behind a wall counts, or the flood of one street would show in the yard next to it. A cell
      // in a wall takes the water on its open side, so that the level there meets the house without a gap.
      for (const side of [-1, 1]) {
        const seen = float(1).toVar();
        for (let k = 1; k <= SOFT_REACH; k++) {
          const wall = isSolid(i.add(side * k * ax), j.add(side * k * az)).toVar();
          seen.assign(select(wall.and(inWall.not()), 0, seen));
          add(side * k, select(wall, 0, seen));
        }
      }
      const soft = sum.div(weight.max(0.01)).toVar();
      soft.y.assign(select(inWall, me.y, soft.y));
      me.assign(mix(me, soft, smoothstep(0.03, 0.35, front).mul(smoothstep(0, 0.05, weight))));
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
    const walls = vec2(0).toVar();
    for (let a = -3; a <= 3; a++) {
      for (let b = -3; b <= 3; b++) {
        if (a * a + b * b > 10) continue;
        const [ci, cj] = [i.add(a * 2), j.add(b * 2)];
        const c = cell(ci, cj).toVar();
        If(isSolid(ci, cj), () => { walls.addAssign(vec2(a / 3, b / 3)); }).Else(() => {
          const place = ivec2(ci.clamp(0, nx - 1), cj.clamp(0, nz - 1));
          const level = select(c.x.greaterThan(0.05), textureLoad(flow, place).x, c.x.add(c.w)).toVar();
          lo.assign(min(lo, level));
          hi.assign(max(hi, level));
          push.addAssign(c.yz);
          If(c.x.greaterThan(0.05), () => { most.assign(max(most, textureLoad(fields, place).w)); });
        });
      }
    }
    const heading = push.div(max(length(push), 0.01));
    // Not for walls beside the front, because held back there it ended in the street like a block, with a gap to the houses.
    const found = vec4(min(lo, hi), hi, heading.mul(most).mul(smoothstep(8, 3, dot(walls, heading))));
    textureStore(jumpNext, uvec2(globalId.xy), select(hi.greaterThan(NOTHING + 1), found, vec4(0))).toWriteOnly();
  })().compute(halves, [8, 8]);

  const smoothJump = Fn(() => {
    const i = int(globalId.x);
    const j = int(globalId.y);
    const sum = vec4(0).toVar();
    let all = 0;
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const share = Math.exp(-(a * a + b * b) / 3);
        all += share;
        sum.addAssign(textureLoad(jumpNext, ivec2(i.add(a).clamp(0, hx - 1), j.add(b).clamp(0, hz - 1))).mul(share));
      }
    }
    textureStore(jump, uvec2(globalId.xy), sum.div(all)).toWriteOnly();
  })().compute(halves, [8, 8]);

  const widening = [];
  for (let k = 0; k < WIDEN; k += 2) widening.push(widen(flow, flowNext), widen(flowNext, flow));
  return { jump, broad, passes: [gather, blur(broad, broadNext, [1, 0]), blur(broadNext, broad, [0, 1]), showFlow, ...widening, soften(flow, flowNext, [1, 0]), soften(flowNext, flow, [0, 1]), findJump, smoothJump] };
}
