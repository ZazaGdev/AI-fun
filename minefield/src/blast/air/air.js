import { flowAt } from './flow.js';
import { boundsOf, stepsDue, stepsIn } from './grid.js';
import { createLight } from './light.js';
import { createMarch } from './march.js';
import { createProbe } from './probe.js';
import { dustOnTheSun } from './shade.js';
import { createSim } from './sim.js';

export function createAir(renderer, picture, trailsOf) {
  const sim = createSim(renderer);
  const light = createLight(renderer, sim);
  const march = createMarch(picture, sim, light.map);
  const shadow = dustOnTheSun(light.map);
  const flow = () => march.flow([0, 1].map((set) => flowAt(sim.steps, set)));
  let probe = null;
  let seen = null;
  // Because the checks must be able to measure one blast alone.
  let most = Infinity;

  return {
    drawn: () => march.mesh.visible,
    shade: shadow.shade,
    warm() {
      sim.warm();
      light.update();
      march.mesh.visible = true;
    },
    update({ blasts, now }) {
      if (blasts !== seen) {
        seen = blasts;
        if (sim.steps) sim.clear();
        else sim.source.reset();
      }
      march.mesh.visible = false;
      shadow.on.value = 0;
      if (!blasts.length || now < blasts[0].at) return;
      const list = most < blasts.length ? blasts.slice(0, most) : blasts;
      sim.source.write(list, now, trailsOf);
      for (let due = stepsDue(list, now, sim.steps); due > 0; due--) sim.step(list);
      if (!sim.steps || sim.steps >= stepsIn(list)) return;
      light.update();
      flow();
      march.since(now - list[0].at);
      march.within(boundsOf(list, now));
      march.mesh.visible = true;
      shadow.on.value = 1;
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
