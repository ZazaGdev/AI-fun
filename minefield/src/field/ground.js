import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, float, luminance, mix, mx_noise_float, normalize, output, positionWorld, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { MAT, WALL } from '../materials/library.js';
import { PIT } from './layout.js';
import { wave } from './noise.js';

export const intoTheDistance = (sky) => {
  const away = positionWorld.sub(cameraPosition).length();
  const fade = smoothstep(28, 85, positionWorld.xz.length());
  const seen = sky.skyAt(normalize(positionWorld.sub(cameraPosition)), float(1.5));
  return vec4(mix(output.rgb, seen, fade.mul(smoothstep(8, 20, away))), 1);
};

function lattice(pointsOf, across, along) {
  const positions = [];
  const indices = [];
  for (let j = 0; j <= along; j++) {
    for (let i = 0; i <= across; i++) positions.push(...pointsOf(i / across, j / along));
  }
  for (let j = 0; j < along; j++) {
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      const b = a + across + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createGround(library, sky) {
  const at = positionWorld.xz;
  const near = library.layer(MAT, at, 1.15);
  const wide = library.layer(MAT, vec2(at.x.mul(0.8).sub(at.y.mul(0.6)), at.x.mul(0.6).add(at.y.mul(0.8))).add(7.3), 3.9);
  const patch = library.layer(MAT, at.add(31.7), 17).color.g.mul(9).clamp(0, 1);
  // Physical for its mirror share: at this grazing angle the standard one washes the far ground grey.
  const flat = new MeshPhysicalNodeMaterial();
  const both = mix(near.color, wide.color, 0.45);
  const ground = mix(both, vec3(0.98, 1.08, 0.42).mul(luminance(both)), 0.8).mul(mix(float(0.36), float(0.72), patch));
  // Past the last blades the ground stands for the meadow itself, or a flat green band shows where they end.
  const beyond = smoothstep(7, 13, at.x.abs().max(at.y.abs()).sub(PIT));
  const broad = mx_noise_float(vec3(at.x.mul(0.34), 0, at.y.mul(0.5))).mul(0.6).add(mx_noise_float(vec3(at.x.mul(1.3), 4, at.y.mul(1.7))).mul(0.4));
  const clumps = mx_noise_float(vec3(at.x.mul(5.5), 9, at.y.mul(5.5)));
  const blades = mx_noise_float(vec3(at.x.mul(19), 2, at.y.mul(13)));
  const meadow = mix(vec3(0.105, 0.115, 0.032), vec3(0.25, 0.19, 0.07),broad.mul(1.5).add(0.55).clamp(0, 1)).mul(clumps.mul(0.75).add(blades.mul(0.55)).add(1).max(0.25));
  flat.colorNode = mix(ground, meadow, beyond);
  flat.specularIntensityNode = mix(float(1), float(0.08), beyond);
  const stands = vec3(clumps, 0, blades).mul(beyond.mul(1.3));
  flat.normalNode = cameraViewMatrix.mul(vec4(normalize(vec3(near.slope.x, 1, near.slope.y.negate()).add(stands)), 0)).xyz;
  flat.roughnessNode = float(0.95);
  flat.metalnessNode = float(0);
  flat.aoNode = mix(near.ao, float(1), beyond);
  flat.outputNode = intoTheDistance(sky);

  const FAR = 90;
  const hole = PIT + 0.012;
  const height = (x, z) => -0.006 + wave(x * 3, z * 3, 78) * 0.004;
  const sheet = (x0, x1, z0, z1) => {
    const geometry = lattice((u, v) => {
      const x = x0 + (x1 - x0) * u;
      const z = z0 + (z1 - z0) * v;
      return [x, height(x, z), z];
    }, 40, 40);
    const mesh = new Mesh(geometry, flat);
    mesh.receiveShadow = true;
    return mesh;
  };
  const meshes = [sheet(-FAR, FAR, -FAR, -hole), sheet(-FAR, FAR, hole, FAR), sheet(-FAR, -hole, -hole, hole), sheet(hole, FAR, -hole, hole)];

  const depth = attribute('aDepth', 'float');
  const loam = library.layer(WALL, vec2(attribute('aAlong', 'float'), positionWorld.y), 0.34);
  const wall = new MeshStandardNodeMaterial();
  wall.side = DoubleSide;
  const earth = mix(loam.color, vec3(1.08, 0.94, 0.76).mul(luminance(loam.color)), 0.65);
  wall.colorNode = mix(earth.mul(vec3(0.18, 0.16, 0.12)), earth.mul(vec3(0.36, 0.3, 0.25)), smoothstep(0.1, 0.5, depth));
  wall.aoNode = mix(float(0.75), float(0.3), depth).mul(loam.ao);
  wall.roughnessNode = float(0.96);
  wall.metalnessNode = float(0);
  for (const [ux, uz, nx, nz] of [[1, 0, 0, -1], [1, 0, 0, 1], [0, 1, -1, 0], [0, 1, 1, 0]]) {
    const depths = [];
    const alongs = [];
    const geometry = lattice((u, v) => {
      const s = (u - 0.5) * 2 * hole;
      alongs.push(s);
      const ragged = v === 0 ? 0 : wave(s * 41 + nx, v * 7 + nz, 79) * 0.008 + wave(s * 13, nx + nz * 3 + v * 2, 80) * 0.012 - v * 0.006;
      const out = hole + ragged;
      const x = ux * s + nx * out;
      const z = uz * s + nz * out;
      depths.push(v);
      return [x, v === 0 ? height(x, z) : -0.005 - v * 0.115, z];
    }, 420, 5);
    geometry.setAttribute('aDepth', new BufferAttribute(new Float32Array(depths), 1));
    geometry.setAttribute('aAlong', new BufferAttribute(new Float32Array(alongs), 1));
    const mesh = new Mesh(geometry, wall);
    Object.assign(mesh, { castShadow: true, receiveShadow: true });
    meshes.push(mesh);
  }
  return meshes;
}
