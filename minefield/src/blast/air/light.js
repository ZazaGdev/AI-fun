import { If, Loop, exp, float, int, ivec3, length, max, min, smoothstep, step, texture3D, vec2, vec3, vec4, textureStore } from 'three/tsl';
import { SOIL } from '../../field/layout.js';
import { sunWorld } from '../../picture/frame.js';
import { LIGHT_CELLS, MOST_BLASTS, ORIGIN, PER_BLAST, SIZE } from './grid.js';
import { createStorage, overCells } from './sim.js';

export const DUST = 7;
export const EARTH = 9;
// Below this the matter is a haze nobody sees, and it would give every cloud a soft rim.
export const CLEAR = 0.028;
export const sigmaOf = (m) => max(m.x.sub(CLEAR), 0).mul(DUST).add(max(m.y.sub(CLEAR), 0).mul(EARTH));

const TO_SUN = [[0.07, 0.11], [0.18, 0.12], [0.32, 0.16], [0.5, 0.2], [0.74, 0.28], [1.08, 0.4], [1.56, 0.56], [2.24, 0.8]];
const UP = [[0.2, 0.3], [0.55, 0.45], [1.15, 0.8]];

export function createLight(renderer, sim) {
  const map = createStorage(LIGHT_CELLS);
  const size = vec3(...SIZE);
  const origin = vec3(...ORIGIN);
  const { list, count, since } = sim.source;

  const gather = overCells(LIGHT_CELLS, (id) => {
    const uvw = vec3(id).add(0.5).div(vec3(...LIGHT_CELLS)).toVar();
    const p = origin.add(uvw.mul(size)).toVar();
    const thickAt = (away) => {
      const at = uvw.add(away.div(size)).toVar();
      const out = at.sub(0.5).abs().toVar();
      return sigmaOf(texture3D(sim.matter, at, 0)).mul(step(max(max(out.x, out.y), out.z), 0.5));
    };
    const toSun = float(0).toVar();
    for (const [away, long] of TO_SUN) toSun.addAssign(thickAt(sunWorld.mul(away)).mul(long));
    const above = float(0).toVar();
    for (const [away, long] of UP) above.addAssign(thickAt(vec3(0, away, 0)).mul(long));

    // From the blasts and not the matter, because old and young dust weigh the same in a cell.
    const youth = float(0).toVar();
    const glow = float(0).toVar();
    Loop(MOST_BLASTS, ({ i }) => {
      If(i.lessThan(count), () => {
        const one = list.element(int(i).mul(PER_BLAST)).toVar();
        const age = since.sub(one.z).toVar();
        If(age.greaterThan(0).and(age.lessThan(1.6)), () => {
          const reach = min(age.mul(2), 2.2).add(0.7);
          youth.assign(max(youth, smoothstep(1.5, 0.45, age).mul(smoothstep(reach, reach.mul(0.6), length(p.xz.sub(one.xy))))));
          const heart = vec3(one.x, SOIL + 0.2, one.y);
          glow.assign(max(glow, smoothstep(0.15, 0.03, age).mul(smoothstep(0.75, 0.15, length(p.sub(heart))))));
        });
      });
    });
    textureStore(map, id, vec4(toSun, exp(above.mul(-0.6)), glow, youth)).toWriteOnly();
  });

  return {
    map,
    update: () => renderer.compute(gather),
  };
}
