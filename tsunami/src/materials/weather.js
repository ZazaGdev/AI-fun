import { abs, float, max, mix, select, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { MUD_COLOR, soak } from './library.js';
import { gridUv } from './ground-material.js';

// Over eight metres of wall, because the highest splash differs from cell to cell and standing water does not. A place far above or
// below the others counts less and less and is never left out at once: with a limit the mark got a step wherever one place more came in.
const ALONG = [-3.8, -1.9, 1.9, 3.8];
const APART = 2.5;
export function highestAt(dress, place, beside, own) {
  const seen = smoothstep(-6, -3, own).toVar();
  const from = max(own, -3).toVar();
  let [sum, count] = [from.mul(seen), seen];
  for (const away of ALONG) {
    const near = texture(dress.marks, gridUv(place.add(beside.mul(away))), 0).x.toVar();
    const off = near.sub(from).div(APART);
    const share = smoothstep(-6, -3, near).mul(1 - (away / 4.8) ** 2).div(off.mul(off).add(1)).toVar();
    sum = sum.add(near.mul(share));
    count = count.add(share);
  }
  return select(own.greaterThan(-10), sum.div(count.max(0.001)), -20).toVar();
}

// One function for walls, cars, boats and leaves, because their tide marks have to meet at the same line.
export function weathered({ dress, chop }, { p, n, color, rough, hold = 1, reach = 0.9, own = null }) {
  const place = p.xz.add(n.xz.mul(reach)).toVar();
  const marks = texture(dress.marks, gridUv(place), 0).toVar();
  const byZ = step(abs(n.z), abs(n.x)).toVar();
  const across = mix(p.x, p.z, byZ).toVar();
  const beside = mix(vec2(1, 0), vec2(0, 1), byZ).toVar();
  const highest = highestAt(dress, place, beside, marks.x);
  const flat = vec2(across, p.y);
  const patchy = texture(chop, flat.div(17)).r.mul(0.5).add(0.5).saturate().toVar();
  const fine = texture(chop, flat.div(1.9)).a.toVar();
  const streaks = texture(chop, vec2(across.div(2.3), p.y.div(60))).r.mul(0.5).add(0.5).saturate().toVar();
  const under = highest.sub(p.y).sub(texture(chop, vec2(across.div(19), 0.31)).a.mul(0.07).add(fine.mul(0.03))).toVar();
  const runs = smoothstep(0.62, 0.85, streaks);
  const line = max(smoothstep(-0.015, 0.03, under), smoothstep(-0.45, 0.05, under).mul(runs).mul(0.35)).mul(step(-10, marks.x)).toVar();
  const lower = smoothstep(0.1, 3.4, under).toVar();
  // Walls dry from the top down, so the dark part sinks towards the ground while the coat above it turns pale.
  const wet = line.mul(smoothstep(0.3, 0.9, marks.y.add(lower.mul(0.35)).sub(0.2).sub(runs.mul(0.12)))).toVar();
  const scum = smoothstep(0.075, 0.02, abs(under.sub(0.05))).mul(fine.mul(0.35).add(0.75)).mul(line).toVar();
  const older = smoothstep(0.05, 0.01, abs(under.sub(0.62).add(fine.mul(0.04)))).add(smoothstep(0.04, 0.01, abs(under.sub(1.35)))).mul(0.3).mul(line);
  const lying = smoothstep(0.35, 0.85, n.y).toVar();
  const washed = streaks.mul(0.75).add(fine.mul(0.15)).add(0.45);
  const upright = mix(0.2, 0.42, patchy).add(lower.mul(0.42)).mul(washed);
  const coat = mix(upright, mix(0.72, 0.97, patchy), lying);
  let dirt = line.mul(coat).max(scum.mul(0.75)).add(older).mul(hold).saturate();
  if (own) {
    const q = own.rest;
    const blots = texture(chop, vec2(q.x.add(q.z), q.y).div(3.3)).r.mul(0.5).add(0.5);
    const dribbles = texture(chop, vec2(q.x.add(q.z).div(1.7), q.y.div(23))).r.mul(0.5).add(0.5);
    const carried = mix(blots.mul(0.35).add(dribbles.mul(0.45)).add(0.22), blots.mul(0.3).add(0.68), lying);
    dirt = mix(dirt, max(dirt.mul(0.7), carried), own.soil).saturate();
  }
  dirt = dirt.toVar();
  const silt = MUD_COLOR.mul(mix(2.35, 1.75, wet)).mul(patchy.mul(0.3).add(fine.mul(0.12)).add(0.82));
  return {
    wet, dirt, streaks,
    color: soak(mix(mix(color, silt, dirt), vec3(0.07, 0.054, 0.036), scum.mul(0.6)), wet.mul(0.85)),
    rough: mix(mix(rough, float(0.9), dirt.mul(0.85)), 0.38, wet.mul(0.7)),
  };
}
