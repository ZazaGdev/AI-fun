import { DepthTexture, FloatType, Matrix4, MeshBasicNodeMaterial, OrthographicCamera, RenderTarget, Scene, Vector3 } from 'three/webgpu';
import { Fn, Loop, float, fract, getViewPosition, screenCoordinate, screenUV, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';

const SIZE = 2048;
const SPAN = 44;
const STEPS = 22;
const REACH = 34;

export function createShafts(renderer, sun, sunColor) {
  const target = new RenderTarget(SIZE, SIZE);
  target.depthTexture = new DepthTexture(SIZE, SIZE, FloatType);
  const eye = new OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 1, 260);
  const middle = new Vector3(0, 1, -11);
  eye.position.copy(sun).multiplyScalar(120).add(middle);
  eye.lookAt(middle);
  eye.updateMatrixWorld();

  const sunMatrix = uniform(new Matrix4());
  const world = uniform(new Matrix4());
  const unproject = uniform(new Matrix4());
  const from = uniform(new Vector3());
  const tick = uniform(0);
  const strength = uniform(0.85);
  const toSun = vec3(sun.x, sun.y, sun.z);
  const color = uniform(sunColor.clone());

  const node = (depth) => Fn(() => {
    const view = getViewPosition(screenUV, depth.sample(screenUV).r, unproject);
    const whole = world.mul(vec4(view, 1)).xyz.sub(from);
    const long = whole.length().min(REACH);
    const ray = whole.normalize();
    const step = long.div(STEPS);
    // Interleaved gradient noise, which the temporal smoothing evens out.
    const noise = fract(fract(screenCoordinate.xy.add(tick.mul(5.588)).dot(vec2(0.06711056, 0.00583715))).mul(52.9829189));
    const forward = ray.dot(toSun).max(0);
    const phase = forward.pow(8).mul(1.5).add(forward.pow(2).mul(0.35)).add(0.12);
    const light = float(0).toVar();
    const left = float(1).toVar();
    Loop(STEPS, ({ i }) => {
      const at = from.add(ray.mul(float(i).add(noise).mul(step)));
      const clip = sunMatrix.mul(vec4(at, 1)).xyz;
      const uv = vec2(clip.x.mul(0.5).add(0.5), clip.y.mul(-0.5).add(0.5));
      const stored = texture(target.depthTexture, uv).level(0).r;
      const lit = clip.z.greaterThanEqual(stored.sub(0.0006)).select(float(1), float(0));
      const uneven = at.x.mul(0.9).add(at.z.mul(0.55).sin()).sin().mul(at.z.mul(0.7).add(at.y.mul(1.3)).sin()).mul(0.55).add(1);
      const low = at.y.max(0).mul(-0.55).exp().mul(1.3).add(0.25).mul(at.y.add(2.3).div(2).clamp(0.35, 1)).mul(at.z.add(34).div(12).clamp(0.3, 1));
      const thick = low.mul(uneven).mul(step).mul(0.028);
      light.addAssign(left.mul(thick).mul(lit));
      left.mulAssign(thick.mul(-0.6).exp());
    });
    return vec4(vec3(color).mul(light.mul(phase).mul(strength)), 1);
  })();

  return {
    color, strength, node,
    // Drawn once, as the sun stands still through the morning; what moves is left out.
    async draw(scene, moving) {
      // Stand-ins with bare materials, because compiling the real ones for a second target doubles the loading.
      const casters = new Scene();
      for (const mesh of scene.children) {
        if (!mesh.isMesh || !mesh.castShadow || moving.includes(mesh)) continue;
        const stand = mesh.clone();
        const own = mesh.material;
        stand.material = new MeshBasicNodeMaterial({ side: own.side });
        if (own.maskShadowNode) Object.assign(stand.material, { positionNode: own.castShadowPositionNode ?? own.positionNode, maskNode: own.maskShadowNode });
        if (own.alphaTest) Object.assign(stand.material, { positionNode: own.castShadowPositionNode ?? own.positionNode, colorNode: own.colorNode, alphaTest: own.alphaTest });
        stand.visible = true;
        casters.add(stand);
      }
      renderer.setRenderTarget(target);
      await renderer.compileAsync(casters, eye);
      renderer.render(casters, eye);
      renderer.setRenderTarget(null);
      sunMatrix.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    },
    update(camera, picture) {
      world.value.copy(camera.matrixWorld);
      unproject.value.copy(camera.projectionMatrixInverse);
      from.value.copy(camera.position);
      tick.value = picture % 32;
    },
  };
}
