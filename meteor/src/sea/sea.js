import { BufferAttribute, BufferGeometry, Mesh, MeshStandardNodeMaterial, Vector2 } from 'three/webgpu';
import { attribute, cameraPosition, float, mix, normalize, positionGeometry, positionWorld, smoothstep, texture, transformNormalToView, uniform, varying, vec2, vec3 } from 'three/tsl';
import { HARBOUR, WALL_X, groundHeight, inHarbour } from '../ground/height.js';

const DEEP_BODY = vec3(0.008, 0.022, 0.03);
const SHALLOW_BODY = vec3(0.05, 0.085, 0.07);
const FOAM = vec3(0.55, 0.56, 0.55);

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
    depth[k] = dry ? -1 : Math.max(0, -groundHeight(xs[i], zs[j]));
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
  const calm = smoothstep(-0.2, 2.5, attribute('depth', 'float')).mul(0.8).add(0.2);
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
  const foam = smoothstep(0.34, 0.04, depth.add(surge.mul(0.12))).mul(smoothstep(-0.1, 0.55, lace)).mul(smoothstep(-0.4, 0, depth)).toVar();
  const body = mix(SHALLOW_BODY, DEEP_BODY, smoothstep(0.1, 3.4, depth));
  material.colorNode = mix(body, FOAM, foam);
  // Rougher with distance, because waves too small for a pixel still spread the reflection of the low sun into a road.
  material.roughnessNode = mix(mix(float(0.09), 0.3, smoothstep(25, 1800, away)), float(0.9), foam);
  material.metalnessNode = float(0);
  material.normalNode = transformNormalToView(normal);
  // The far sea would mirror the dark ground of the environment picture through steep waves, so the horizon colour fills in.
  material.emissiveNode = sky.haze.mul(smoothstep(600, 3500, away).mul(0.04));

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
