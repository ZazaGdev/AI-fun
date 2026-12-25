import { float, max, min, texture3D, uniform, vec3 } from 'three/tsl';
import { HIT_AT, blastAt } from '../event/script.js';
import { createBillows } from './billows.js';
import { CELLS, boxAt, sinceAt, timeAt } from './grid.js';
import { createLightVolume } from './light-volume.js';
import { createMarch } from './march.js';
import { createProbe } from './probe.js';
import { createSim } from './sim.js';
import { createStreet } from './street.js';
import { createStreetMarch } from './street-march.js';
import { boxesOf } from './street-map.js';
import { SINK } from './surface.js';
import { farHouses } from '../city/far.js';

export function createCloud({ renderer, noise, sky, seen, trail, shade, buildings, dust }) {
  const sim = createSim(renderer, noise);
  const billows = createBillows(renderer);
  const light = createLightVolume(renderer, sim.matter, sky.sun);
  const street = createStreet(renderer, boxesOf(buildings, farHouses()), sky.sun, dust.map);
  const marcher = createMarch({ sim, light, billows: billows.map, land: street.land, sky, seen, trail });
  const { surface } = marcher;
  const probe = createProbe(renderer, sim);
  const shading = shade.passesFor(sim.matter);
  const streets = createStreetMarch({ street, billows: billows.map, sky, seen, shade });
  const shown = uniform(0);
  let lit = -1;

  function advanceTo(time) {
    while (timeAt(sim.steps) < time - 1e-6) sim.step();
    street.advanceTo(time);
  }

  function update(time) {
    streets.update(time);
    shown.value = sim.steps > 0 ? 1 : 0;
    trail.boxed.value = shown.value;
    shade.follow(sim.steps, Math.max(0, time - HIT_AT));
    if (!sim.steps) return;
    const age = sinceAt(sim.steps);
    const box = boxAt(age);
    const since = Math.max(0, time - HIT_AT);
    surface.update(sim.steps, box, age, since);
    marcher.lead.value = Math.max(0, timeAt(sim.steps) - Math.max(HIT_AT, time));
    marcher.blast.value = blastAt(time);
    trail.boxLow.value.set(...box.origin);
    trail.boxHigh.value.set(...CELLS).multiplyScalar(box.cell).add(trail.boxLow.value);
    if (lit !== sim.steps) {
      light.update(box.cell);
      shade.update(box);
      renderer.compute(shading);
      lit = sim.steps;
    }
  }

  const air = {
    shown,
    march: marcher.march,
    street: streets.air,
    entry(ray) {
      const safe = ray.add(vec3(1e-6));
      const t0 = surface.origin.sub(vec3(0, SINK, 0)).sub(seen.eye).div(safe);
      const t1 = surface.origin.add(surface.size.mul(surface.cell)).sub(seen.eye).div(safe);
      const near = min(t0, t1).toVar();
      const far = max(t0, t1).toVar();
      const from = max(max(near.x, near.y), near.z).max(0).toVar();
      return min(min(far.x, far.y), far.z).greaterThan(from).select(from, float(1e7));
    },
    speedAt: (p) => texture3D(sim.velocity, surface.uvwOf(p), 0).xyz,
  };

  return {
    sim,
    light,
    shade,
    air,
    probe: probe.read,
    street,
    advanceTo,
    update,
    warm() {
      billows.bake();
      sim.warm();
      light.update(1.4);
      renderer.compute(shading);
      probe.warm();
      street.warm();
    },
    restart() {
      sim.clear();
      street.clear();
      streets.air.shown.value = 0;
      lit = -1;
      shown.value = 0;
      shade.follow(0, 0);
      trail.boxed.value = 0;
    },
  };
}
