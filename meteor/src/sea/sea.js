import { BufferAttribute, BufferGeometry, Mesh, MeshStandardNodeMaterial, Vector2 } from 'three/webgpu';
import { abs, attribute, cameraPosition, float, max, mix, normalize, output, positionGeometry, positionWorld, smoothstep, texture, transformNormalToView, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { HARBOUR, WALL_X, groundHeight, inHarbour } from '../ground/height.js';

const DEEP_BODY = vec3(0.008, 0.022, 0.03);
const SHALLOW_BODY = vec3(0.05, 0.085, 0.07);
const FOAM = vec3(0.55, 0.56, 0.55);
const GLINT_KNEE = 1.1;
const GLINT_TOP = 3.2;

function lines(edges) {
  const out = [];
  for (const [from, to, step] of edges) for (let v = from; v < to - 1e-6; v += step) out.push(v);
  out.push(edges.at(-1)[1]);
  return out;
}

function grid() {
  const far = [];
  for (let x = -130, step = 3.5; x > -6500; x -= step, step *= 1.08) far.push(x);
  const xs = [...far.reverse(), ...lines([[-126, -60, 3], [-60, WALL_X - 0.1, 1.6]])];
  const sides = [];
  for (let z = 230, step = 3; z < 6500; z += step, step *= 1.08) sides.push(z);
  const zs = [...sides.map((z) => -z).reverse(), ...lines([[-226, HARBOUR.z0 + 0.05, 2.5], [HARBOUR.z0 + 0.05, HARBOUR.z1 - 0.05, 2], [HARBOUR.z1 - 0.05, 227, 2.5]]), ...sides];
  const [nx, nz] = [xs.length, zs.length];
  const position = new Float32Array(nx * nz * 3);
  const depth = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    position[k * 3] = xs[i];
    position[k * 3 + 2] = zs[j];
    // Under the town there is no water, and a negative depth tells the shader to leave these points flat and hidden.
    const dry = xs[i] > 2 && !inHarbour(xs[i], zs[j]) && groundHeight(xs[i], zs[j]) > 0.45;
    depth[k] = dry ? -1 : -groundHeight(xs[i], zs[j]);
  }
  const index = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i;
    const corners = [a, a + nx, a + 1, a + nx + 1];
    if (corners.every((c) => depth[c] < 0)) continue;
    index.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('depth', new BufferAttribute(depth, 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export function createSea({ tiles, chop, sky }) {
  const material = new MeshStandardNodeMaterial();
  const shift = uniform(new Vector2());
  const [swell, short] = tiles.textures;
  const [long, near] = tiles.sizes;
  const at = positionGeometry.xz;
  // Swell left standing at the edge cuts the beach in the teeth of the grid.
  const calm = smoothstep(-0.2, 2.5, attribute('depth', 'float')).mul(0.95).add(0.05);
  const reach = at.sub(vec2(cameraPosition.x, cameraPosition.z)).length();
  const rise = texture(swell, at.div(long), 0).x.add(texture(short, at.div(near), 0).x).mul(calm).mul(smoothstep(1400, 250, reach));
  material.positionNode = positionGeometry.add(vec3(0, rise, 0));

  const p = positionWorld;
  const depth = varying(attribute('depth', 'float'));
  const away = p.sub(cameraPosition).length();
  const steady = smoothstep(-0.2, 2.5, depth).mul(0.75).add(0.25);
  const slope = texture(swell, p.xz.div(long)).yz.mul(1.15)
    .add(texture(short, p.xz.div(near)).yz)
    .add(texture(short, p.xz.div(5.3).add(vec2(0.37, 0.11))).yz.mul(smoothstep(90, 10, away).mul(0.45)))
    .add(texture(chop, p.xz.div(211).add(shift)).yz.mul(0.0004))
    .mul(steady).toVar();
  const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));

  const lace = texture(chop, p.xz.div(3.7).add(shift.mul(9))).x;
  const surge = texture(chop, p.xz.div(29).add(shift.mul(3))).a;
  const slow = texture(chop, p.xz.div(83).add(shift)).a;
  // From far off the fine pattern turns into rows of equal shapes, so there only its mean is left.
  const fine = mix(smoothstep(-0.1, 0.55, lace), float(0.6), smoothstep(25, 120, away));
  const wobbled = depth.add(surge.mul(0.1)).add(slow.mul(0.09));
  const swollen = smoothstep(-0.35, 0.45, slow.add(surge.mul(0.5)));
  const line = (at, from, to) => smoothstep(mix(float(from), float(to), swollen), 0, abs(wobbled.sub(at)));
  const broken = (size, turn) => smoothstep(-0.2, 0.35, texture(chop, p.xz.div(size).add(turn).add(shift.mul(4))).a);
  const foam = max(line(0.03, 0.035, 0.15).mul(broken(19, 0.2).mul(0.7).add(0.3)), line(0.34, 0.02, 0.09).mul(broken(27, 0.6)).mul(0.7))
    .max(line(0.7, 0.015, 0.06).mul(broken(33, 0.45)).mul(0.4)).mul(fine).mul(smoothstep(-0.2, -0.05, depth)).toVar();
  const body = mix(SHALLOW_BODY, DEEP_BODY, smoothstep(0.1, 3.4, depth));
  material.colorNode = mix(body, FOAM, foam);
  // Rougher with distance, because waves too small for a pixel still spread the reflection of the low sun into a road.
  material.roughnessNode = mix(mix(float(0.09), 0.3, smoothstep(25, 1800, away)), float(0.9), foam);
  material.metalnessNode = float(0);
  material.normalNode = transformNormalToView(normal);
  // The far sea would mirror the dark ground of the environment picture through steep waves, so the horizon colour fills in.
  material.emissiveNode = sky.haze.mul(smoothstep(600, 3500, away).mul(0.04));
  // The mirrored low sun would otherwise burn out into a ball at the horizon that outshines the sun itself.
  const bright = output.rgb.dot(vec3(0.3, 0.59, 0.11)).max(0.0001);
  const room = GLINT_TOP - GLINT_KNEE;
  const shouldered = bright.min(GLINT_KNEE).add(float(1).sub(bright.sub(GLINT_KNEE).max(0).div(room).negate().exp()).mul(room));
  // Waves this far off are smaller than a pixel and average to a smooth sheet, so rows of swell are put back into the light.
  // Long along the shore and deep towards the sea, because perspective presses a kilometre of water into a few lines of pixels.
  const rows = texture(chop, p.xz.div(vec2(150, 520)).add(shift.mul(0.6))).a.add(texture(chop, p.xz.div(vec2(47, 190)).add(shift.mul(1.7))).x.mul(0.7));
  const broke = mix(float(1), smoothstep(-0.35, 0.4, rows).mul(0.75).add(0.6), smoothstep(0.5, 1.8, bright));
  material.outputNode = vec4(output.rgb.mul(shouldered.div(bright)).mul(broke), output.a);

  const mesh = new Mesh(grid(), material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return {
    mesh,
    update(now) {
      tiles.update(now);
      shift.value.set((now * 0.0021) % 1, (now * 0.0013) % 1);
    },
  };
}
