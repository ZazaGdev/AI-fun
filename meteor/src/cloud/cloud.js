import { texture3D, uniform } from 'three/tsl';
import { HIT_AT, blastAt } from '../event/script.js';
import { createBillows } from './billows.js';
import { CELLS, boxAt, sinceAt, timeAt } from './grid.js';
import { createLightVolume } from './light-volume.js';
import { createMarch } from './march.js';
import { createMist } from './mist.js';
import { createProbe } from './probe.js';
import { createSim } from './sim.js';
import { createStreet } from './street.js';
import { createStreetMarch } from './street-march.js';
import { boxesOf } from './street-map.js';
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
  const mist = createMist({ billows: billows.map, sky, seen });
  const shown = uniform(0);
  let lit = -1;

  function advanceTo(time) {
    while (timeAt(sim.steps) < time - 1e-6) sim.step();
    street.advanceTo(time);
  }

  function update(time) {
    streets.update(time);
    mist.update(time);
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
    const wider = surface.margin.value;
    trail.boxLow.value.set(...box.origin);
    trail.boxHigh.value.set(...CELLS).multiplyScalar(box.cell).add(trail.boxLow.value);
    trail.boxLow.value.x -= wider;
    trail.boxLow.value.z -= wider;
    trail.boxHigh.value.x += wider;
    trail.boxHigh.value.z += wider;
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
    mist,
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
