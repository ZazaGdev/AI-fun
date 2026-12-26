import { BackSide, BoxGeometry, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, fract, inverseSqrt, max, min, mix, positionGeometry, screenCoordinate, screenUV, sin, smoothstep, texture3D,
  uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { sunWorld } from '../../picture/frame.js';
import { CELL, ORIGIN, SIZE } from './grid.js';
import { CLEAR, sigmaOf } from './light.js';
import { lumpNoise } from './noise.js';

const STEPS = 72;
const TILE = 1;
const FINER = 3.4;
// Because numbers must be read through old dust: at this optical depth a line of sight loses a little over half.
const OLD_MOST = 0.8;
const YOUNG_MOST = 6;
const BROAD = 0.4;
const THINNED = 0.55;
const LATE_MOST = 0.55;
const PALER = 0.6;

export function createMarch(picture, { matter, drift }, light) {
  const low = uniform(new Vector3(...ORIGIN));
  const high = uniform(new Vector3(...ORIGIN).add(new Vector3(...SIZE)));
  const sets = [0, 1].map(() => ({ weight: uniform(0.5), offset: uniform(new Vector3()) }));
  const late = uniform(0);
  const noise = lumpNoise();

  const geometry = new BoxGeometry(1, 1, 1);
  const world = mix(low, high, positionGeometry.add(0.5));
  const at = varying(world);
  const size = vec3(...SIZE);
  const origin = vec3(...ORIGIN);

  const march = Fn(() => {
    const ray = at.sub(cameraPosition).normalize().toVar();
    const safe = ray.add(vec3(1e-6)).toVar();
    const t0 = low.sub(cameraPosition).div(safe);
    const t1 = high.sub(cameraPosition).div(safe);
    const [nearer, farther] = [min(t0, t1).toVar(), max(t0, t1).toVar()];
    const from = max(max(max(nearer.x, nearer.y), nearer.z), 0.3).toVar();
    const along = cameraViewMatrix.mul(vec4(ray, 0)).z.negate();
    const to = min(min(min(farther.x, farther.y), farther.z), picture.viewDepth(screenUV).div(along.max(0.05))).toVar();
    const sum = vec3(0).toVar();
    const clear = float(1).toVar();
    If(to.greaterThan(from), () => {
      const stride = max(float(CELL * 0.45), to.sub(from).div(STEPS - 8)).toVar();
      // A hash, because an ordered pattern shows as cross-hatching once the half size picture is stretched.
      const jitter = fract(sin(screenCoordinate.xy.dot(vec2(12.9898, 78.233))).mul(43758.5453));
      const t = from.add(stride.mul(jitter)).toVar();
      const depth = float(0).toVar();
      const against = ray.dot(sunWorld).max(0).pow(3).toVar();
      Loop(STEPS, () => {
        If(t.greaterThanEqual(to).or(clear.lessThan(0.02)), () => { Break(); });
        const p = cameraPosition.add(ray.mul(t)).toVar();
        const uvw = p.sub(origin).div(size).toVar();
        const m = texture3D(matter, uvw, 0).toVar();
        const held = m.x.add(m.y).toVar();
        If(held.greaterThan(CLEAR), () => {
          const lit = texture3D(light, uvw, 0).toVar();
          const [a, b] = sets.map(({ offset }, k) => p.sub(texture3D(drift[k], uvw, 0).xyz).div(TILE).add(offset).toVar());
          const [wa, wb] = [sets[0].weight, sets[1].weight];
          const even = inverseSqrt(wa.mul(wa).add(wb.mul(wb)));
          const blend = (x, y) => x.sub(0.5).mul(wa).add(y.sub(0.5).mul(wb)).mul(even).add(0.5);
          const na = texture3D(noise, a, 0).xy;
          const nb = texture3D(noise, b, 0).xy;
          const n = blend(na, nb).toVar();
          const leading = wa.greaterThan(wb).select(a, b).toVar();
          // Faded out while the sets change places, or the finest grain would jump in one picture.
          const fine = mix(float(0.5), texture3D(noise, leading.mul(FINER).add(0.37), 0).y, smoothstep(0, 0.35, abs(wa.sub(wb)))).toVar();
          const youth = lit.w.toVar();
          const lump = n.x.mul(0.5).add(n.y.mul(0.32)).add(fine.mul(0.18)).toVar();
          const drawn = mix(float(0.5), texture3D(noise, leading.mul(vec3(0.3, 1.5, 1.1)).add(0.71), 0).y, smoothstep(0, 0.35, abs(wa.sub(wb)))).toVar();
          const wisp = abs(drawn.sub(0.5)).mul(2).oneMinus().mul(0.55).add(n.x.mul(0.3)).add(fine.mul(0.15)).toVar();
          // Because ten blasts would otherwise leave a field of equal lumps.
          const coarse = vec3(BROAD);
          const broadAt = (shift) => blend(texture3D(noise, a.mul(coarse).add(shift), 0).xy, texture3D(noise, b.mul(coarse).add(shift), 0).xy);
          const broad = broadAt(vec3(0.19)).toVar();
          const old = mix(wisp, broad.x.mul(0.75).add(broad.y.mul(0.25)), 0.65).sub(0.5).mul(1.5).add(0.5);
          const shape = mix(old, lump, youth.mul(0.85)).toVar();
          const soft = mix(float(0.24), float(0.035), youth).toVar();
          const bite = smoothstep(float(0.56).sub(soft), float(0.56).add(soft), shape.add(held.mul(0.42))).toVar();
          const earthBite = smoothstep(0.5, 0.58, fine.mul(0.55).add(n.y.mul(0.45)).add(m.y.mul(0.35))).toVar();
          const lumpy = youth.mul(0.6).add(0.4).toVar();
          const thinned = mix(float(1), float(THINNED), late.mul(youth.oneMinus()));
          const dusty = max(m.x.sub(CLEAR), 0).mul(bite).mul(mix(float(6.5), float(11), youth)).mul(shape.sub(0.5).mul(lumpy).mul(1.35).add(1.1)).mul(thinned).toVar();
          const earthy = max(m.y.sub(CLEAR), 0).mul(earthBite).mul(22).toVar();
          const smoke = smoothstep(0.3, 0.65, m.z).toVar();
          // Because around the eye itself dust is only a veil over everything.
          const sigma = dusty.add(earthy).mul(smoothstep(0.35, 0.9, t)).toVar();
          If(sigma.greaterThan(0.01), () => {
            const most = mix(mix(float(OLD_MOST), float(LATE_MOST), late), float(YOUNG_MOST), youth).toVar();
            const gathered = max(most.sub(depth), 0).mul(exp(sigma.mul(stride).div(most).negate()).oneMinus()).toVar();
            depth.addAssign(gathered);
            const share = clear.mul(exp(gathered.negate()).oneMinus()).toVar();
            const towards = sunWorld.mul(0.06).div(TILE);
            const there = blend(texture3D(noise, a.add(towards), 0).xy, texture3D(noise, b.add(towards), 0).xy).toVar();
            const near = n.x.sub(there.x).mul(1.5).add(n.y.sub(there.y)).mul(1.3).mul(lumpy).mul(youth.mul(0.65).add(0.35));
            // Because once the small lumps have gone, only the large shapes are left to show where the sun stands.
            const far = broad.x.sub(broadAt(vec3(0.19).add(sunWorld.mul(0.14 * BROAD))).x).mul(5).mul(youth.oneMinus());
            const facing = near.add(far).add(0.5).clamp(0, 1).toVar();
            const sunned = exp(lit.x.mul(-0.9)).mul(mix(float(0.12), float(1.6), facing)).toVar();
            const open = lit.y.mul(0.75).add(0.25).toVar();
            const rim = against.mul(sunned).mul(bite.mul(held).clamp(0, 1).oneMinus()).toVar();
            const dustLight = vec3(0.056, 0.049, 0.047).mul(open).add(vec3(0.29, 0.2, 0.122).mul(sunned)).add(vec3(0.3, 0.22, 0.13).mul(rim)).toVar();
            // Because old dust is paler than the soil it hangs over, and dark smudges read as holes in the picture.
            dustLight.mulAssign(late.mul(youth.oneMinus()).mul(PALER).add(1));
            const soilLight = vec3(0.007, 0.006, 0.0055).mul(open).add(vec3(0.062, 0.038, 0.021).mul(sunned));
            const smokeLight = vec3(0.04, 0.052, 0.075).mul(open).add(vec3(0.08, 0.085, 0.095).mul(sunned));
            const soiled = earthy.div(earthy.add(dusty).max(1e-4)).toVar();
            const color = mix(mix(dustLight, smokeLight, smoke), soilLight, soiled).add(vec3(0.2, 0.095, 0.018).mul(lit.z.mul(shape).mul(soiled.oneMinus().mul(0.5).add(0.5))));
            sum.addAssign(color.mul(share));
            clear.subAssign(share);
          });
          t.addAssign(stride);
        }).Else(() => {
          // Longer strides only because the matter is no finer than a cell, so no edge is stepped over.
          t.addAssign(max(stride, float(CELL * 0.9)));
        });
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
    since(seconds) {
      late.value = Math.min(1, Math.max(0, (seconds - 1.5) / 3));
    },
    within(bounds) {
      low.value.set(...bounds.low);
      high.value.set(...bounds.high);
    },
    flow(which) {
      sets.forEach((set, k) => {
        set.weight.value = which[k].weight;
        set.offset.value.set(...which[k].offset);
      });
    },
  };
}
