import { AgXToneMapping, Color, HalfFloatType, NoToneMapping, RGFormat, RenderPipeline, Scene, UnsignedByteType } from 'three/webgpu';
import {
  Fn, builtinAOContext, cameraViewMatrix, float, fract, luminance, mix, mrt, normalView, output, packNormalToRGB, pass, renderOutput, sample, screenCoordinate, screenUV, sin, smoothstep, uniform, unpackRGBToNormal, vec2, vec3, vec4, velocity,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';

export function createPicture(renderer, scene, camera, exposure) {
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
  const time = uniform(0);

  // Spray is laid over the smoothed picture, because it has no single depth or speed and would leave trails in the smoothing.
  const airScene = new Scene();
  const air = pass(airScene, camera, { type: HalfFloatType, depthBuffer: false });
  const near = uniform(camera.near);
  const far = uniform(camera.far);
  const mainDepth = main.getTextureNode('depth');
  const mist = air.getTextureNode();

  const under = uniform(0);
  const murk = uniform(new Color(0.1, 0.078, 0.052));
  const open = smooth.rgb.max(0);
  const reach = near.mul(far).div(near.add(mainDepth.sample(screenUV).r.mul(far.sub(near))));
  const seen = mix(open, murk.mul(screenUV.y.oneMinus().mul(0.7).add(0.5)), under.mul(reach.mul(-1.6).exp().oneMinus()));

  const light = seen.mul(float(1).sub(mist.a.saturate())).add(mist.rgb.max(0));
  const glow = bloom(vec4(light, 1), 0.14, 0.7, 2.2 / exposure);
  const graded = Fn(() => {
    const lit = light.add(glow.rgb).toVar();
    const shown = renderOutput(vec4(lit.mul(exposure), 1), AgXToneMapping, renderer.outputColorSpace).rgb.toVar();
    const l = luminance(shown).toVar();
    shown.assign(mix(vec3(l), shown, 1.11));
    shown.assign(mix(shown, shown.mul(shown).mul(float(3).sub(shown.mul(2))), 0.32));
    const corner = screenUV.sub(0.5).length();
    shown.mulAssign(float(1).sub(smoothstep(0.35, 0.85, corner).mul(0.2)));
    const grain = fract(sin(screenCoordinate.xy.dot(vec2(12.9898, 78.233)).add(time)).mul(43758.5453)).sub(0.5);
    return vec4(shown.add(grain.mul(0.018)), 1);
  });
  pipeline.outputNode = graded();

  return {
    depthBefore: beforeDepth,
    addSpray: (child) => airScene.add(child),
    distance: (uv) => near.mul(far).div(near.add(mainDepth.sample(uv).r.mul(far.sub(near)))),
    ahead: (world) => cameraViewMatrix.mul(vec4(world, 1)).z.negate(),
    render(tick, murkLight = 0) {
      under.value = murkLight > 0 ? 1 : 0;
      if (murkLight) murk.value.setRGB(0.1, 0.078, 0.052).multiplyScalar(murkLight);
      time.value = tick % 97;
      pipeline.render();
    },
    setScale(scale) {
      for (const one of [before, main]) one.setResolutionScale(scale);
    },
    dispose: () => pipeline.dispose(),
  };
}

