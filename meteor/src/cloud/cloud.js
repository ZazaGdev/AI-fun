import { HalfFloatType, Vector2, Vector3 } from 'three/webgpu';
import { Fn, If, dot, float, rtt, screenUV, uniform, vec3, vec4 } from 'three/tsl';
import { HIT_AT, HIT_POINT, UP } from '../event/script.js';
import { awayAt, rayOf, upsampled } from '../picture/half.js';
import { boxAt, sinceAt, timeAt } from './grid.js';
import { createLightVolume } from './light-volume.js';
import { createMarch } from './march.js';
import { createProbe } from './probe.js';
import { createSim } from './sim.js';

export function createCloud({ renderer, noise, sky, seen }) {
  const sim = createSim(renderer, noise);
  const light = createLightVolume(renderer, sim.matter, sky.sun);
  const marcher = createMarch({ sim, light, noise, sky, seen });
  const probe = createProbe(renderer, sim);
  const size = uniform(new Vector2(1, 1));
  const shown = uniform(0);
  const centre = uniform(new Vector3(...HIT_POINT));
  let lit = -1;
  let target = null;
  let scale = 1;

  function advanceTo(time) {
    while (timeAt(sim.steps) < time - 1e-6) sim.step();
  }

  function update(time, drawing) {
    size.value.set(Math.floor(drawing.x * scale * 0.5), Math.floor(drawing.y * scale * 0.5));
    shown.value = sim.steps > 0 ? 1 : 0;
    if (!sim.steps) return;
    const since = sinceAt(sim.steps);
    const box = boxAt(since);
    marcher.origin.value.set(...box.origin);
    marcher.cell.value = box.cell;
    marcher.since.value = since;
    marcher.lead.value = Math.max(0, timeAt(sim.steps) - Math.max(HIT_AT, time));
    centre.value.set(HIT_POINT[0] + 1.2 * since, HIT_POINT[1] + Math.min(260, 25 + since * 7), HIT_POINT[2] + 0.4 * since);
    if (lit !== sim.steps) {
      light.update(box.cell);
      lit = sim.steps;
    }
  }

  const over = (color, before, trail) => {
    const depth = before.getTextureNode('depth');
    target = rtt(marcher.march(depth), null, null, { type: HalfFloatType });
    target.setResolutionScale(0.5 * scale);
    const dustLayer = target;
    const smokeLayer = trail.layer(depth);
    const U = vec3(...UP);
    return Fn(() => {
      const base = color.sample(screenUV).toVar();
      const out = base.rgb.toVar();
      const ray = rayOf(seen, screenUV).toVar();
      const mine = awayAt(seen, depth, screenUV, ray).toVar();
      const smoke = vec4(0).toVar();
      const dust = vec4(0).toVar();
      If(trail.smoking.greaterThan(0), () => { smoke.assign(upsampled(smokeLayer, trail.size, seen, depth, mine)); });
      If(shown.greaterThan(0), () => { dust.assign(upsampled(dustLayer, size, seen, depth, mine)); });
      const w = seen.eye.sub(vec3(...HIT_POINT));
      const b = dot(ray, U);
      const e = dot(U, w);
      const d = dot(ray, w);
      const along = e.sub(b.mul(d)).div(float(1).sub(b.mul(b)).max(1e-4)).max(0);
      const smokeFirst = along.mul(b).sub(d).lessThan(dot(centre.sub(seen.eye), ray)).toVar();
      const back = smokeFirst.select(dust, smoke).toVar();
      const front = smokeFirst.select(smoke, dust).toVar();
      out.assign(out.mul(back.a.oneMinus()).add(back.rgb));
      out.assign(out.mul(front.a.oneMinus()).add(front.rgb));
      return vec4(out, base.a);
    })();
  };

  return {
    sim,
    light,
    carve: marcher.carve,
    probe: probe.read,
    advanceTo,
    update,
    over,
    setScale(value) {
      scale = value;
      target?.setResolutionScale(0.5 * scale);
    },
    warm() {
      sim.warm();
      light.update(1.4);
      probe.warm();
    },
    restart() {
      sim.clear();
      lit = -1;
      shown.value = 0;
    },
  };
}
