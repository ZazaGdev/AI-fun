import { AgXToneMapping, HalfFloatType, NoToneMapping, RGFormat, RenderPipeline } from 'three/webgpu';
import { Fn, float, fract, luminance, mix, mrt, output, pass, renderOutput, rtt, screenCoordinate, screenUV, sin, smoothstep, uniform, vec2, vec3, vec4, velocity } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';

export function createPicture(renderer, scene, camera, near, exposure, shafts) {
  renderer.toneMapping = NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  const pipeline = new RenderPipeline(renderer);
  pipeline.outputColorTransform = false;

  const main = pass(scene, camera, { type: HalfFloatType });
  main.setMRT(mrt({ output, velocity }));
  Object.assign(main.getTexture('velocity'), { type: HalfFloatType, format: RGFormat });
  const halo = rtt(shafts.node(main.getTextureNode('depth')), null, null, { type: HalfFloatType });
  halo.setResolutionScale(0.5);
  const hazed = main.getTextureNode('output').add(vec4(halo.rgb, 0));
  const smooth = traa(hazed, main.getTextureNode('depth'), main.getTextureNode('velocity'), camera);

  const close = pass(near, camera, { type: HalfFloatType });
  const soft = gaussianBlur(close.getTextureNode(), null, 1.1, { resolutionScale: 1 });

  const time = uniform(0);
  const exposed = uniform(exposure);
  const nose = uniform(1);
  const beauty = smooth.rgb.max(0).mul(float(1).sub(soft.a.mul(nose))).add(soft.rgb.max(0).mul(nose));
  const glow = bloom(vec4(beauty, 1), 0.12, 0.6, 2.6 / exposure);
  const graded = Fn(() => {
    const lit = beauty.add(glow.rgb).toVar();
    const shown = renderOutput(vec4(lit.mul(exposed), 1), AgXToneMapping, renderer.outputColorSpace).rgb.toVar();
    const l = luminance(shown).toVar();
    shown.assign(mix(vec3(l), shown, 1.18));
    shown.assign(mix(shown, shown.mul(shown).mul(float(3).sub(shown.mul(2))), 0.34));
    const corner = screenUV.sub(0.5).length();
    shown.mulAssign(float(1).sub(smoothstep(0.35, 0.85, corner).mul(0.24)));
    const grain = fract(sin(screenCoordinate.xy.dot(vec2(12.9898, 78.233)).add(time)).mul(43758.5453)).sub(0.5);
    return vec4(shown.add(grain.mul(0.016)), 1);
  });
  pipeline.outputNode = graded();

  return {
    exposed, nose,
    compile: (renderer) => main.compileAsync(renderer),
    render(tick) {
      time.value = tick % 97;
      pipeline.render();
    },
    setScale(scale) {
      main.setResolutionScale(scale);
    },
    dispose: () => pipeline.dispose(),
  };
}
