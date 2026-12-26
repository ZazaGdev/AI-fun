import { AgXToneMapping, HalfFloatType, NoToneMapping, RGFormat, RenderPipeline, Scene } from 'three/webgpu';
import {
  Fn, convertToTexture, float, fract, luminance, mix, mrt, normalView, output, packNormalToRGB, pass, perspectiveDepthToViewZ, renderOutput, sample, screenCoordinate, screenSize, screenUV, sin,
  smoothstep, uniform, unpackRGBToNormal, vec2, vec3, vec4, velocity,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';

const DISC = [[0.95, 0.31], [0.31, 0.95], [-0.59, 0.81], [-1, 0], [-0.59, -0.81], [0.31, -0.95], [0.95, -0.31], [0.35, 0.12], [-0.3, 0.24], [-0.05, -0.38]];

export function createPicture(renderer, scene, camera, exposure) {
  renderer.toneMapping = NoToneMapping;
  const pipeline = new RenderPipeline(renderer);
  pipeline.outputColorTransform = false;

  const main = pass(scene, camera, { type: HalfFloatType });
  main.setMRT(mrt({ output, normal: vec4(packNormalToRGB(normalView), 1), velocity }));
  Object.assign(main.getTexture('velocity'), { type: HalfFloatType, format: RGFormat });
  const colour = main.getTextureNode('output');
  const depth = main.getTextureNode('depth');
  const normals = main.getTextureNode('normal');
  const normal = sample((uv) => unpackRGBToNormal(normals.sample(uv).rgb));

  const shade = ao(depth, normal, camera);
  shade.resolutionScale = 0.5;
  shade.radius.value = 0.16;
  shade.thickness.value = 0.25;
  shade.scale.value = 1.25;
  shade.samples.value = 12;
  shade.useTemporalFiltering = true;

  const occlusion = mix(float(1), shade.getTextureNode().sample(screenUV).r, normals.sample(screenUV).a);
  const covered = convertToTexture(vec4(colour.rgb.mul(occlusion), colour.a));
  const smooth = traa(covered, depth, main.getTextureNode('velocity'), camera);
  const settled = smooth.getTextureNode();

  // Laid over the smoothed picture, because dust has no single depth or speed and would leave trails in the smoothing.
  const airScene = new Scene();
  const air = pass(airScene, camera, { type: HalfFloatType, depthBuffer: false });
  // Half size, because dust has no edge to lose and its large quads lie over one another many times.
  air.setResolutionScale(0.5);
  const haze = air.getTextureNode();

  const near = uniform(camera.near);
  const far = uniform(camera.far);
  const focus = uniform(10);
  const time = uniform(0);
  const exposed = uniform(exposure);

  const beauty = Fn(() => {
    const away = perspectiveDepthToViewZ(depth.sample(screenUV).r, near, far).negate();
    const soft = smoothstep(focus.mul(1.25).add(2.5), focus.mul(3.2).add(14), away);
    const step = vec2(1).div(screenSize).mul(soft.mul(screenSize.y).mul(0.0022));
    let sum = settled.sample(screenUV).rgb;
    for (const [x, y] of DISC) sum = sum.add(settled.sample(screenUV.add(step.mul(vec2(x, y)))).rgb);
    const dusty = haze.sample(screenUV);
    return vec4(sum.div(DISC.length + 1).max(0).mul(float(1).sub(dusty.a.saturate())).add(dusty.rgb.max(0)), 1);
  })();
  const lit = convertToTexture(beauty);
  const glow = bloom(lit, 0.09, 0.55, 2.4 / exposure);

  const graded = Fn(() => {
    const sum = lit.sample(screenUV).rgb.add(glow.rgb).toVar();
    const shown = renderOutput(vec4(sum.mul(exposed), 1), AgXToneMapping, renderer.outputColorSpace).rgb.toVar();
    const l = luminance(shown).toVar();
    shown.assign(mix(vec3(l), shown, 1.14).max(0));
    shown.assign(mix(shown, shown.mul(shown).mul(float(3).sub(shown.mul(2))), 0.32));
    // A shoulder of our own, because AgX lets a white enamel in this sun run to 0.97, where it has no shape left.
    const over = shown.sub(0.78).max(0);
    shown.assign(shown.min(0.78).add(over.div(-0.135).exp().oneMinus().mul(0.135)));
    const corner = screenUV.sub(0.5).length();
    shown.mulAssign(float(1).sub(smoothstep(0.38, 0.86, corner).mul(0.24)));
    const grain = fract(sin(screenCoordinate.xy.dot(vec2(12.9898, 78.233)).add(time)).mul(43758.5453)).sub(0.5);
    return vec4(shown.add(grain.mul(0.022)), 1);
  });
  pipeline.outputNode = graded();

  return {
    exposed, focus,
    addAir: (child) => airScene.add(child),
    viewDepth: (uv) => perspectiveDepthToViewZ(depth.sample(uv).r, near, far).negate(),
    // Because a first render builds one pipeline after another, and these are built side by side.
    async compile() {
      await main.compileAsync(renderer);
      await air.compileAsync(renderer);
    },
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
