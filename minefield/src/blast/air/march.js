import { BackSide, BoxGeometry, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import {
  Break, Fn, If, Loop, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, fract, max, min, mix, positionGeometry, screenCoordinate, screenUV, sin, texture3D, uniform, varying, vec2,
  vec3, vec4,
} from 'three/tsl';
import { sunWorld } from '../../picture/frame.js';
import { CELL, ORIGIN, SIZE } from './grid.js';

const STEPS = 72;
const DUST = 7;
const EARTH = 9;
// Below this the matter is a haze nobody sees, and it would give every cloud a soft rim.
const CLEAR = 0.028;
const TO_SUN = [[0.12, 0.16], [0.3, 0.3], [0.7, 0.55]];

export function createMarch(picture, matter) {
  const low = uniform(new Vector3(...ORIGIN));
  const high = uniform(new Vector3(...ORIGIN).add(new Vector3(...SIZE)));

  const geometry = new BoxGeometry(1, 1, 1);
  const world = mix(low, high, positionGeometry.add(0.5));
  const at = varying(world);
  const size = vec3(...SIZE);
  const origin = vec3(...ORIGIN);

  const sigmaOf = (m) => max(m.x.sub(CLEAR), 0).mul(DUST).add(max(m.y.sub(CLEAR), 0).mul(EARTH));
  const read = (p) => texture3D(matter, p.sub(origin).div(size), 0);

  const march = Fn(() => {
    const ray = at.sub(cameraPosition).normalize().toVar();
    const safe = ray.add(vec3(1e-6)).toVar();
    const t0 = low.sub(cameraPosition).div(safe);
    const t1 = high.sub(cameraPosition).div(safe);
    const [nearer, farther] = [min(t0, t1).toVar(), max(t0, t1).toVar()];
    const from = max(max(max(nearer.x, nearer.y), nearer.z), 0.05).toVar();
    const along = cameraViewMatrix.mul(vec4(ray, 0)).z.negate();
    const to = min(min(min(farther.x, farther.y), farther.z), picture.viewDepth(screenUV).div(along.max(0.05))).toVar();
    const sum = vec3(0).toVar();
    const clear = float(1).toVar();
    If(to.greaterThan(from), () => {
      const stride = max(float(CELL * 0.8), to.sub(from).div(STEPS - 1)).toVar();
      const jitter = fract(sin(screenCoordinate.xy.dot(vec2(12.9898, 78.233))).mul(43758.5453));
      const t = from.add(stride.mul(jitter)).toVar();
      Loop(STEPS, () => {
        If(t.greaterThanEqual(to).or(clear.lessThan(0.02)), () => { Break(); });
        const p = cameraPosition.add(ray.mul(t)).toVar();
        const m = read(p).toVar();
        const sigma = sigmaOf(m).toVar();
        If(sigma.greaterThan(0), () => {
          const thick = float(0).toVar();
          for (const [away, long] of TO_SUN) thick.addAssign(sigmaOf(read(p.add(sunWorld.mul(away)))).mul(long));
          const lit = exp(thick.mul(-0.8)).toVar();
          const earthy = m.y.div(m.x.add(m.y).max(1e-4)).mul(1.6).clamp(0, 1).toVar();
          const dusty = mix(vec3(0.045, 0.038, 0.035), vec3(0.36, 0.23, 0.12), lit);
          const soil = mix(vec3(0.011, 0.008, 0.007), vec3(0.095, 0.058, 0.032), lit);
          const share = clear.mul(exp(sigma.mul(stride).negate()).oneMinus()).toVar();
          sum.addAssign(mix(dusty, soil, earthy).mul(share));
          clear.subAssign(share);
        });
        t.addAssign(stride);
      });
    });
    const covers = clear.oneMinus().toVar();
    return vec4(sum.div(covers.max(1e-4)), covers);
  })();

  const material = new MeshBasicNodeMaterial();
  material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world, 1));
  material.colorNode = march.rgb;
  material.opacityNode = march.a;
  // Its far faces, so that the box is still drawn with the eye inside it.
  Object.assign(material, { side: BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  // Drawn first, because the puffs, the flash and the plume must lie over the dust.
  mesh.renderOrder = -1;
  picture.addAir(mesh);

  return {
    mesh,
    within(bounds) {
      low.value.set(...bounds.low);
      high.value.set(...bounds.high);
    },
  };
}
