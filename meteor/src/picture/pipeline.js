import { AgXToneMapping, HalfFloatType, NoToneMapping, RGFormat, RenderPipeline, UnsignedByteType } from 'three/webgpu';
import {
  Fn, builtinAOContext, float, fract, luminance, mix, mrt, normalView, output, packNormalToRGB, pass, renderOutput, rtt, sample, screenCoordinate, screenUV, sin, smoothstep, uniform, unpackRGBToNormal, vec2, vec3, vec4, velocity,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { createAir } from './air.js';
import { createShock } from './shock.js';
import { createTrails } from '../city/trails.js';
import { createShards } from '../fall/shards.js';
import { createFlames } from '../fires/flames.js';

export function createPicture(renderer, scene, camera, exposure, fall, cloud, strike, thrown, fires) {
  renderer.toneMapping = NoToneMapping;
  const pipeline = new RenderPipeline(renderer);
  pipeline.outputColorTransform = false;

  const before = pass(scene, camera, { type: UnsignedByteType });
  before.transparent = false;
  before.setMRT(mrt({ output: packNormalToRGB(normalView), velocity }));
  const beforeSpeed = before.getTexture('velocity');
  Object.assign(beforeSpeed, { type: HalfFloatType, format: RGFormat });
  const beforeNormal = sample((uv) => unpackRGBToNormal(before.getTextureNode().sample(uv)));
  const beforeDepth = before.getTextureNode('depth');

  const shade = ao(beforeDepth, beforeNormal, camera);
  shade.resolutionScale = 0.5;
  shade.radius.value = 1.6;
  shade.thickness.value = 1.5;
  shade.scale.value = 1.15;
  shade.samples.value = 12;
  shade.useTemporalFiltering = true;

  const main = pass(scene, camera, { type: HalfFloatType });
  main.setMRT(mrt({ output, velocity }));
  const mainSpeed = main.getTexture('velocity');
  Object.assign(mainSpeed, { type: HalfFloatType, format: RGFormat });
  main.contextNode = builtinAOContext(shade.getTextureNode().sample(screenUV).r);

  const smooth = traa(main.getTextureNode('output'), main.getTextureNode('depth'), main.getTextureNode('velocity'), camera);
  const air = createAir({ seen: fall.trail.seen, cloud: cloud.air, trail: fall.trail });
  const trails = createTrails({ thrown, seen: fall.trail.seen, strike, sky: cloud.sky, shade: cloud.shade, billows: cloud.billows });
  const flames = createFlames({ fires, seen: fall.trail.seen, strike, billows: cloud.billows, camera });
  const dusted = trails.over(air.over(smooth, before, main.getTextureNode('output')), before, air.dust);
  const hazy = rtt(flames.over(dusted, before, air.dust), null, null, { type: HalfFloatType });
  const time = uniform(0);
  const exposed = uniform(exposure);
  const flash = uniform(0);

  const shock = createShock({ seen: fall.trail.seen, strike });
  const shards = createShards({ seen: fall.trail.seen });
  // After both histories, which would smear a thing that runs this fast.
  const light = shock.bend(hazy, beforeDepth, air.dust).rgb.max(0).add(fall.shine(before)).add(shards.light(beforeDepth, air.dust));
  const glow = bloom(vec4(light, 1), 0.14, 0.7, 2.2 / exposure);
  const graded = Fn(() => {
    const lit = light.add(glow.rgb).toVar();
    const shown = renderOutput(vec4(lit.mul(exposed), 1), AgXToneMapping, renderer.outputColorSpace).rgb.toVar();
    const l = luminance(shown).toVar();
    shown.assign(mix(vec3(l), shown, 1.16));
    shown.assign(mix(shown, shown.mul(shown).mul(float(3).sub(shown.mul(2))), 0.32));
    const corner = screenUV.sub(0.5).length();
    shown.mulAssign(float(1).sub(smoothstep(0.35, 0.85, corner).mul(0.2)));
    const grain = fract(sin(screenCoordinate.xy.dot(vec2(12.9898, 78.233)).add(time)).mul(43758.5453)).sub(0.5);
    return vec4(mix(shown, vec3(1, 0.98, 0.95), flash).add(grain.mul(0.018)), 1);
  });
  pipeline.outputNode = graded();

  return {
    shock: shock.state,
    render(tick, clock) {
      // By the clock, so that the grain stands still while the time does.
      if (clock !== undefined) {
        time.value = Math.round(clock * 60) % 97;
        air.setTime(clock);
        shards.update(clock);
        flames.update(clock);
      }
      fall.tick();
      shock.update(camera.position);
      exposed.value = exposure * fall.eye.exposure;
      // Against what is shown, or the closing eye would leave sunlit walls glowing.
      glow.threshold.value = 2.2 / exposed.value;
      flash.value = fall.eye.flash;
      pipeline.render();
    },
    setScale(scale) {
      for (const one of [before, main, hazy]) one.setResolutionScale(scale);
      air.setScale(scale);
      trails.setScale(scale);
      shards.setScale(scale);
      flames.setScale(scale);
    },
    // Because a first render builds one pipeline after another, and these are built side by side.
    async compile() {
      await before.compileAsync(renderer);
      await main.compileAsync(renderer);
    },
    dispose: () => pipeline.dispose(),
  };
}
