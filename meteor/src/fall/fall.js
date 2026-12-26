import { Vector2, Vector3 } from 'three/webgpu';
import { Fn, If, float, perspectiveDepthToViewZ, screenUV, uniform, vec3 } from 'three/tsl';
import { HIT_AT, HIT_POINT, along, blastAt, distanceLeft, ease, lightAt, lightColorAt } from '../event/script.js';
import { exposureAt, flashAt } from '../picture/eye.js';
import { createHead } from './head.js';
import { createFallLight } from './light.js';
import { createNoise } from './noise3d.js';
import { createTrail } from './trail.js';

const SQUARE = new Vector3(...HIT_POINT);

export function createFall({ renderer, scene, camera, sky }) {
  const noise = createNoise();
  const lamp = createFallLight(scene);
  const head = createHead(noise);
  const trail = createTrail({ noise, sky });
  const { seen } = trail;
  const drawing = new Vector2();
  const forward = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const eye = { exposure: 1, flash: 0 };
  let ticks = 0;
  const glare = uniform(0);

  function update(time) {
    camera.updateMatrixWorld();
    renderer.getDrawingBufferSize(drawing);
    const tanY = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
    forward.setFromMatrixColumn(camera.matrixWorld, 2).negate();
    right.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(tanY * camera.aspect);
    up.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(tanY);
    seen.eye.value.copy(camera.position);
    seen.forward.value.copy(forward);
    seen.right.value.copy(right);
    seen.up.value.copy(up);
    seen.near.value = camera.near;
    seen.far.value = camera.far;
    head.pixel.value = (2 * tanY) / drawing.y;

    lamp.update(time);
    head.update(time, camera);
    trail.update(time);

    const shine = time < HIT_AT ? lightAt(time) : 0;
    const source = sky.head;
    const at = along(Math.max(40, distanceLeft(HIT_AT - time)));
    source.at.value.set(...at);
    source.toward.value.set(...at).sub(camera.position).normalize();
    source.color.value.setRGB(...lightColorAt(time));
    source.power.value = lightAt(time);
    const blast = blastAt(time);
    if (time >= HIT_AT) {
      // The dome lights the haze round it as the head of the fall did.
      source.at.value.set(HIT_POINT[0], HIT_POINT[1] + 18, HIT_POINT[2]);
      source.toward.value.copy(source.at.value).sub(camera.position).normalize();
      source.color.value.setRGB(1, 0.9, 0.68);
      source.power.value = 110 * blast;
    }
    // Gone with the dome, or it sits as a white spot on the dark earth that stands where the dome was.
    glare.value = time >= HIT_AT ? blast * (1 - ease(0.27, 0.55, time - HIT_AT)) : 0;

    const away = source.at.value.distanceTo(SQUARE);
    const reach = Math.min(2, Math.max(0.5, (away / Math.max(1, source.at.value.distanceTo(camera.position))) ** 2));
    eye.exposure = exposureAt(time, shine > 0 ? reach : 1);
    eye.flash = flashAt(time);
  }

  return {
    eye,
    update,
    light: lamp,
    headPower: head.power,
    trail,
    noise,
    shine(before) {
      const depth = before.getTextureNode('depth');
      return Fn(() => {
        const ray = seen.forward.add(seen.right.mul(screenUV.x.mul(2).sub(1))).add(seen.up.mul(float(1).sub(screenUV.y.mul(2)))).normalize().toVar();
        const z = perspectiveDepthToViewZ(depth.sample(screenUV).r, seen.near, seen.far).negate().toVar();
        const away = z.greaterThan(seen.far.mul(0.93)).select(float(1e7), z.div(ray.dot(seen.forward))).toVar();
        const light = vec3(head.shine(seen.eye, ray, away)).toVar();
        If(glare.greaterThan(0), () => {
          // Scattered in the air and the eye, so it lies over whatever stands before the dome.
          const off = ray.sub(sky.head.toward).length();
          const wide = off.div(-0.035).exp().mul(9).add(off.div(-0.16).exp().mul(1.3)).add(off.div(-0.8).exp().mul(0.22));
          light.addAssign(vec3(1, 0.86, 0.58).mul(wide.mul(glare)));
        });
        return light;
      })();
    },
    // Counted in pictures and not in time, so that the noise of the march still averages out while the time stands.
    tick() {
      seen.tick.value = ticks++ % 64;
    },
    dump() {
      const { light, fill } = lamp;
      return {
        at: light.position.toArray(), intensity: light.intensity, color: light.color.toArray(), fill: fill.intensity,
        flash: eye.flash, sky: [...sky.head.at.value.toArray(), sky.head.power.value],
      };
    },
  };
}
