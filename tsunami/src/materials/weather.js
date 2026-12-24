import { abs, float, max, mix, smoothstep, step, texture, vec2 } from 'three/tsl';
import { MUD_COLOR, soak } from './library.js';
import { gridUv } from './ground-material.js';

// One function for walls, cars, boats and leaves, because their tide marks have to meet at the same line.
export function weathered({ dress, chop }, { p, n, color, rough, hold = 1, reach = 0.9 }) {
  const marks = texture(dress.marks, gridUv(p.xz.add(n.xz.mul(reach))), 0).toVar();
  const across = mix(p.x, p.z, step(abs(n.z), abs(n.x)));
  const flat = vec2(across, p.y);
  const patchy = texture(chop, flat.div(17)).r.mul(0.5).add(0.5).saturate();
  const streaks = texture(chop, vec2(across.div(2.3), p.y.div(60))).r.mul(0.5).add(0.5).saturate().toVar();
  const ragged = texture(chop, vec2(across.div(19), 0.31)).a.mul(0.3).add(texture(chop, flat.div(4)).a.mul(0.09));
  const under = marks.x.sub(p.y).sub(ragged).toVar();
  const line = max(smoothstep(-0.03, 0.05, under), smoothstep(-0.75, 0.1, under).mul(smoothstep(0.62, 0.8, streaks)).mul(0.7)).mul(step(-10, marks.x)).toVar();
  const wet = line.mul(smoothstep(0.35, 0.95, marks.y)).toVar();
  const rim = smoothstep(0.28, 0, abs(under.sub(0.1)));
  const lower = smoothstep(0, 2.2, under);
  const dirt = line.mul(mix(0.3, 0.62, patchy).add(rim.mul(0.25)).add(lower.mul(0.2))).mul(mix(1, streaks.mul(0.6).add(0.6), 0.7)).mul(hold).saturate().toVar();
  return {
    wet, dirt, streaks,
    color: soak(mix(color, MUD_COLOR.mul(mix(2.6, 1.9, wet)), dirt), wet),
    rough: mix(mix(rough, float(0.85), dirt.mul(0.7)), 0.2, wet.mul(0.8)),
  };
}
