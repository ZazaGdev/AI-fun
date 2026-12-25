import { boundsOf, stepsDue, stepsIn } from './grid.js';
import { createMarch } from './march.js';
import { createProbe } from './probe.js';
import { createSim } from './sim.js';

export function createAir(renderer, picture, trailsOf) {
  const sim = createSim(renderer);
  const march = createMarch(picture, sim.matter);
  let probe = null;
  let seen = null;
  // Because the checks must be able to measure one blast alone.
  let most = Infinity;

  return {
    drawn: () => march.mesh.visible,
    warm() {
      sim.warm();
      march.mesh.visible = true;
    },
    update({ blasts, now }) {
      if (blasts !== seen) {
        seen = blasts;
        if (sim.steps) sim.clear();
        else sim.source.reset();
      }
      march.mesh.visible = false;
      if (!blasts.length || now < blasts[0].at) return;
      const list = most < blasts.length ? blasts.slice(0, most) : blasts;
      sim.source.write(list, now, trailsOf);
      for (let due = stepsDue(list, now, sim.steps); due > 0; due--) sim.step(list);
      if (!sim.steps || sim.steps >= stepsIn(list)) return;
      march.within(boundsOf(list, now));
      march.mesh.visible = true;
    },
    only(count) {
      most = count ?? Infinity;
      seen = null;
    },
    probe(x, z) {
      probe ??= createProbe(renderer, sim);
      return probe.read(x, z);
    },
  };
}
