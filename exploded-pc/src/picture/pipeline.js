import { AgXToneMapping, HalfFloatType, NoToneMapping, RenderPipeline, RGFormat, UnsignedByteType } from 'three/webgpu';
import {
  Fn, builtinAOContext, float, fract, luminance, mix, mrt, normalView, packNormalToRGB, pass, renderOutput, sample, screenCoordinate, screenUV, sin, smoothstep, texture, uniform, unpackRGBToNormal, vec2, vec3, vec4, velocity,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';

const EXPOSURE = 1.4;

export function createPicture(renderer, scene, camera) {
  renderer.toneMapping = NoToneMapping;
  const pipeline = new RenderPipeline(renderer);
  pipeline.outputColorTransform = false;

  const before = pass(scene, camera, { type: UnsignedByteType });
  before.transparent = false;
  before.setMRT(mrt({ output: packNormalToRGB(normalView), velocity }));
  const beforeSpeed = before.getTexture('velocity');
  Object.assign(beforeSpeed, { type: HalfFloatType, format: RGFormat });
  const beforeNormal = sample((uv) => unpackRGBToNormal(before.getTextureNode().sample(uv)));

  const shade = ao(before.getTextureNode('depth'), beforeNormal, camera);
  shade.resolutionScale = 0.5;
  shade.radius.value = 0.3;
  shade.thickness.value = 0.25;
  shade.scale.value = 1.3;
  shade.samples.value = 16;
  shade.useTemporalFiltering = true;

  const main = pass(scene, camera, { type: HalfFloatType });
  // The bare texture: the shade's own node in here would be built again, with a shader of its own, for every material.
  main.contextNode = builtinAOContext(texture(shade.getTextureNode().value).sample(screenUV).r);

  // Motion and depth come from the first pass: it has no glass to smear them, and in a second pass the instanced
  // copies would already count as standing still.
  const smooth = traa(main.getTextureNode('output'), before.getTextureNode('depth'), before.getTextureNode('velocity'), camera);

  const time = uniform(0);
  const lit = smooth.rgb.max(0);
  const glow = bloom(vec4(lit, 1), 0.6, 0.85, 0.8);
  const graded = Fn(() => {
    // Read first and not used, because three draws the passes in the order they are met and the main one needs the shade.
    shade.getTextureNode().sample(screenUV).r.toVar();
    const all = lit.add(glow.rgb).toVar();
    const shown = renderOutput(vec4(all.mul(EXPOSURE), 1), AgXToneMapping, renderer.outputColorSpace).rgb.toVar();
    const l = luminance(shown).toVar();
    shown.assign(mix(vec3(l), shown, 1.24));
    shown.assign(mix(shown, shown.mul(shown).mul(float(3).sub(shown.mul(2))), 0.24));
    const corner = screenUV.sub(0.5).length();
    shown.mulAssign(float(1).sub(smoothstep(0.38, 0.88, corner).mul(0.22)));
    const grain = fract(sin(screenCoordinate.xy.dot(vec2(12.9898, 78.233)).add(time)).mul(43758.5453)).sub(0.5);
    return vec4(shown.add(grain.mul(0.011)), 1);
  });
  pipeline.outputNode = graded();

  return {
    render(clock) {
      camera.updateMatrixWorld();
      // By the clock, so that the grain stands still while the time does.
      time.value = Math.round(clock * 60) % 97;
      pipeline.render();
    },
    async compile() {
      await before.compileAsync(renderer);
      await main.compileAsync(renderer);
    },
  };
}
