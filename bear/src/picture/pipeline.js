import { AgXToneMapping, HalfFloatType, NoToneMapping, RGFormat, RenderPipeline } from 'three/webgpu';
import { Fn, float, fract, luminance, mix, mrt, output, pass, renderOutput, rtt, screenCoordinate, screenUV, sin, smoothstep, uniform, vec2, vec3, vec4, velocity } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { createEyeDrops } from './drops.js';
import { createFocus } from './focus.js';
import { breathMist, mist, mistAge, throughLids } from './lids.js';

export function createPicture(renderer, scene, camera, near, exposure, shafts) {
  renderer.toneMapping = NoToneMapping;
  renderer.setClearColor(0x000000, 0);

  const main = pass(scene, camera, { type: HalfFloatType });
  main.setMRT(mrt({ output, velocity }));
  Object.assign(main.getTexture('velocity'), { type: HalfFloatType, format: RGFormat });
  const halo = rtt(shafts.node(main.getTextureNode('depth')), null, null, { type: HalfFloatType });
  halo.setResolutionScale(0.5);
  const hazed = main.getTextureNode('output').add(vec4(halo.rgb, 0));
  const smooth = traa(hazed, main.getTextureNode('depth'), main.getTextureNode('velocity'), camera);
  const focus = createFocus(smooth, main.getViewZNode());

  const close = pass(near, camera, { type: HalfFloatType });
  const soft = gaussianBlur(close.getTextureNode(), null, 1.1, { resolutionScale: 1 });

  const time = uniform(0);
  const exposed = uniform(exposure);
  const nose = uniform(1);
  const blur = uniform(0);
  const drops = createEyeDrops();

  // Two whole pipelines, as a pass that is only switched to nothing would still be paid for.
  const made = (seen, eyes, wet = false) => {
    const pipeline = new RenderPipeline(renderer);
    pipeline.outputColorTransform = false;
    const beauty = seen.rgb.max(0).mul(float(1).sub(soft.a.mul(nose))).add(soft.rgb.max(0).mul(nose));
    const glow = bloom(vec4(beauty, 1), 0.12, 0.6, float(2.6).div(exposed));
    const graded = Fn(() => {
      const lit = beauty.add(glow.rgb).toVar();
      const shown = renderOutput(vec4(lit.mul(exposed), 1), AgXToneMapping, renderer.outputColorSpace).rgb.toVar();
      const l = luminance(shown).toVar();
      shown.assign(mix(vec3(l), shown, 1.18));
      shown.assign(mix(shown, shown.mul(shown).mul(float(3).sub(shown.mul(2))), 0.34));
      const corner = screenUV.sub(0.5).length();
      shown.mulAssign(float(1).sub(smoothstep(0.35, 0.85, corner).mul(0.24)));
      if (eyes) shown.assign(throughLids(breathMist(shown)));
      if (wet) shown.assign(breathMist(shown));
      const grain = fract(sin(screenCoordinate.xy.dot(vec2(12.9898, 78.233)).add(time)).mul(43758.5453)).sub(0.5);
      return vec4(shown.add(grain.mul(0.016)), 1);
    });
    if (!wet) pipeline.outputNode = graded();
    else {
      // Kept as a picture first, so that the drops and the rush of the lunge can look beside each pixel.
      const whole = rtt(graded());
      const rushed = (uv) => {
        const way = uv.sub(0.5).mul(blur);
        let sum = whole.sample(uv);
        for (let i = 1; i < 8; i++) sum = sum.add(whole.sample(uv.sub(way.mul(i / 8))));
        return sum.div(8);
      };
      // Asked for the scene out here too, because three would otherwise draw it one level deeper than for the walk
      // and set up every object anew at the first lunge.
      pipeline.outputNode = vec4(main.getTextureNode('depth').sample(screenUV).x.mul(0)).add(drops.through(rushed));
    }
    return pipeline;
  };
  const walking = made(smooth, false);
  const resting = made(focus.node, true);
  const splashed = made(smooth, false, true);
  let eyes = false;
  let wet = false;

  return {
    exposed, nose, focus, drops,
    effects({ blur: rush, wet: onEye, snort, snortAge }) {
      blur.value = rush * 0.035;
      wet = onEye || rush > 0.01 || snort > 0.01;
      if (snort > 0.01) {
        mist.value = snort;
        mistAge.value = snortAge;
      }
    },
    rest(on) {
      eyes = on;
    },
    compile: (renderer) => main.compileAsync(renderer),
    render(tick) {
      time.value = tick % 97;
      (eyes ? resting : wet ? splashed : walking).render();
    },
    setScale(scale) {
      main.setResolutionScale(scale);
    },
    dispose() {
      walking.dispose();
      resting.dispose();
      splashed.dispose();
    },
  };
}
