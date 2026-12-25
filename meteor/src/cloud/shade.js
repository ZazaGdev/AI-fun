import { HalfFloatType, LinearFilter, StorageTexture, Vector2, Vector3 } from 'three/webgpu';
import {
  If, Loop, abs, clamp, dot, exp, float, globalId, int, ivec2, length, max, min, mix, positionWorld, smoothstep, step, texture, texture3D, textureLoad, textureStore, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { HIT_POINT } from '../event/script.js';
import { CELLS, headDrift, headRing } from './grid.js';
import { overCells } from './sim.js';
import { bulkSigma } from './surface.js';

const SIZE = 160;
const WIDE = 1000;
const STEPS = 64;
const GROUP = [8, 8, 1];

const smooth = (from, to, value) => {
  const k = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

// The shadow of the cloud: a map seen from the sun, so that it reaches far inland of the box the cloud lives in.
export function createShade(sun) {
  const way = new Vector3().copy(sun).normalize();
  const side = new Vector3(0, 1, 0).cross(way).normalize();
  const rise = new Vector3().crossVectors(way, side);
  const middle = new Vector3(...HIT_POINT).addScaledVector(side, 150).addScaledVector(rise, 320);
  const [s, u, v, centre] = [way, side, rise, middle].map((one) => vec3(one.x, one.y, one.z));
  const [raw, soft] = [0, 1].map(() => Object.assign(new StorageTexture(SIZE, SIZE), { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }));

  const on = uniform(0);
  const low = uniform(new Vector3());
  const high = uniform(new Vector3(1, 1, 1));
  const under = uniform(new Vector2(HIT_POINT[0], HIT_POINT[2]));
  const reach = uniform(100);
  const dim = uniform(0);

  const passesFor = (matter) => {
    const gather = overCells([SIZE, SIZE, 1], () => {
      const at = vec2(globalId.xy).add(0.5).div(SIZE).sub(0.5).mul(WIDE).toVar();
      const from = centre.add(u.mul(at.x)).add(v.mul(at.y)).toVar();
      const t0 = low.sub(from).div(s);
      const t1 = high.sub(from).div(s);
      const [nearer, farther] = [min(t0, t1).toVar(), max(t0, t1).toVar()];
      const enter = max(max(nearer.x, nearer.y), nearer.z).toVar();
      const leave = min(min(farther.x, farther.y), farther.z).toVar();
      const sums = vec3(0).toVar();
      If(leave.greaterThan(enter), () => {
        const stride = leave.sub(enter).div(STEPS).toVar();
        Loop(STEPS, ({ i }) => {
          const along = enter.add(float(i).add(0.5).mul(stride)).toVar();
          const m = texture3D(matter, from.add(s.mul(along)).sub(low).div(high.sub(low)), 0).toVar();
          const tau = bulkSigma(m).add(m.x.add(m.y).mul(0.012)).mul(stride).toVar();
          sums.addAssign(vec3(tau, tau.mul(along), tau.mul(along).mul(along)));
        });
      });
      const mean = sums.y.div(sums.x.max(1e-4)).toVar();
      const spread = sums.z.div(sums.x.max(1e-4)).sub(mean.mul(mean)).max(0).sqrt();
      textureStore(raw, globalId.xy, vec4(sums.x.min(30), mean, spread, 0)).toWriteOnly();
    }, GROUP);

    const blur = overCells([SIZE, SIZE, 1], () => {
      const c = ivec2(globalId.xy).toVar();
      const sums = vec3(0).toVar();
      const tau = float(0).toVar();
      for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
          const m = textureLoad(raw, clamp(c.add(ivec2(x, y).mul(int(2))), ivec2(0), ivec2(SIZE - 1))).toVar();
          const share = ((2 - Math.abs(x)) * (2 - Math.abs(y))) / 16;
          const own = m.x.mul(share).toVar();
          tau.addAssign(own);
          sums.addAssign(vec3(own, own.mul(m.y), own.mul(m.z)));
        }
      }
      const by = sums.x.max(1e-4);
      textureStore(soft, globalId.xy, vec4(tau, sums.y.div(by), sums.z.div(by), 0)).toWriteOnly();
    }, GROUP);
    return [gather, blur];
  };

  const sunAt = (p = positionWorld) => {
    const rel = p.sub(centre);
    const uv = vec2(dot(rel, u), dot(rel, v)).div(WIDE).add(0.5);
    const m = texture(soft, uv, 0);
    const behind = smoothstep(m.y.sub(m.z).sub(25), m.y.add(m.z).add(25), dot(rel, s)).oneMinus();
    const inside = step(max(abs(uv.x.sub(0.5)), abs(uv.y.sub(0.5))), 0.49);
    return mix(float(1), exp(m.x.mul(-0.7)).max(0.07), behind.mul(inside).mul(on));
  };

  const skyAt = (p = positionWorld) => smoothstep(reach.mul(0.4), reach.mul(2), length(p.xz.sub(under))).oneMinus().mul(dim).oneMinus();

  function update(box) {
    low.value.set(...box.origin);
    high.value.set(...CELLS).multiplyScalar(box.cell).add(low.value);
  }

  function follow(steps, since) {
    on.value = steps > 0 ? 1 : 0;
    const [x, , z] = headDrift(since);
    under.value.set(HIT_POINT[0] + x * 0.6, HIT_POINT[2] + z * 0.6);
    reach.value = headRing(since).radius * 1.7;
    dim.value = steps > 0 ? 0.45 * smooth(0.5, 8, since) * (1 - smooth(90, 230, since)) : 0;
  }

  return { map: soft, passesFor, sunAt, skyAt, update, follow };
}
