import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { attribute, cameraPosition, float, mix, mx_noise_float, normalize, positionWorld, reflect, smoothstep, time, vec3 } from 'three/tsl';
import { ownSpeed } from '../picture/frame.js';
import { inView } from '../fur/strands.js';
import { LIP_U, POOL } from './ground-height.js';
import { noise2, randomFrom } from './noise.js';
import { END_U, xAt } from './path.js';

// Plain dark wet water for now: the river itself comes with the falls.
function water(wide, long, x, y, z) {
  const material = new MeshPhysicalNodeMaterial({ roughness: 0.14, metalness: 0, specularIntensity: 0.2 });
  material.colorNode = vec3(0.012, 0.018, 0.014);
  const at = positionWorld.mul(vec3(2.3, 0, 1.4)).add(vec3(0, time.mul(0.25), 0));
  const fine = at.mul(3.1);
  material.normalNode = inView(normalize(vec3(mx_noise_float(at).mul(0.11).add(mx_noise_float(fine).mul(0.07)), 1, mx_noise_float(at.add(19)).mul(0.11).add(mx_noise_float(fine.add(7)).mul(0.07)))));
  // The banks and the sky it would mirror are written out, because the sky's own light has no trees in it.
  const mirrored = reflect(positionWorld.sub(cameraPosition).normalize(), vec3(mx_noise_float(at).mul(0.11), 1, mx_noise_float(at.add(19)).mul(0.11)).normalize());
  const sky = smoothstep(0.1, 0.42, mirrored.y.add(mx_noise_float(mirrored.mul(9)).mul(0.1)).sub(mirrored.x.abs().mul(0.5)));
  const banks = mix(vec3(0.014, 0.026, 0.01), vec3(0.09, 0.11, 0.03), mx_noise_float(mirrored.mul(vec3(14, 5, 14))).add(0.4).clamp(0, 1));
  const fresnel = float(1).sub(positionWorld.sub(cameraPosition).normalize().y.abs()).pow(3).mul(0.85).add(0.08);
  material.emissiveNode = mix(banks, vec3(0.3, 0.42, 0.55), sky).mul(fresnel);
  material.envNode = vec3(0);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  const mesh = new Mesh(new PlaneGeometry(wide, long).rotateX(-Math.PI / 2).translate(x, y, z), material);
  mesh.receiveShadow = true;
  return mesh;
}

// Firs as triangles, because a crest of noise alone reads as blue blocks at the end of the valley.
function ridge(far, low, high, color, seed, tree) {
  const random = randomFrom(seed);
  const positions = [];
  const colors = [];
  const index = [];
  const put = (turn, y, tone) => {
    positions.push(Math.cos(turn) * far, y, Math.sin(turn) * far - 20);
    colors.push(color[0] * tone, color[1] * tone, color[2] * tone);
    return positions.length / 3 - 1;
  };
  const crest = (turn) => {
    // Lower down the valley, so that the sky stays open at its end.
    const gap = 1 - 0.55 * Math.max(0, -Math.sin(turn)) ** 24;
    return (low + (high - low) * (0.5 + 0.5 * noise2(turn * 7, seed, seed)) + noise2(turn * 23, 3, seed) * 2) * gap;
  };
  const steps = 480;
  for (let i = 0; i <= steps; i++) {
    const turn = (i / steps) * Math.PI * 2;
    put(turn, -30, 1.5);
    put(turn, crest(turn), 1.05);
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const count = Math.round((Math.PI * 2 * far) / (tree * 0.22));
  for (let i = 0; i < count; i++) {
    const turn = ((i + random()) / count) * Math.PI * 2;
    const tall = tree * (0.35 + random() ** 2 * 0.9);
    const half = (tall * (0.16 + random() * 0.1)) / far;
    const foot = crest(turn) - 1 - random() * tree * 0.7;
    for (let k = 0; k < 4; k++) {
      const from = foot + tall * k * 0.22;
      const wide = half * (1 - k * 0.2);
      index.push(put(turn - wide, from, 1), put(turn, from + tall * 0.36, 0.86), put(turn + wide, from, 1));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('haze', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  const material = new MeshBasicNodeMaterial({ side: 2 });
  material.colorNode = attribute('haze', 'vec3').mul(mx_noise_float(positionWorld.mul(0.09)).mul(0.12).add(1));
  material.fog = false;
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

export function createFar() {
  const x = xAt(END_U);
  return [
    water(30, 2.2, x, -0.42, -(LIP_U - 1)),
    water(44, 130, x, POOL, -(LIP_U + 65)),
    ridge(150, 3, 18, [0.045, 0.085, 0.11], 12, 8),
    ridge(200, 15, 32, [0.11, 0.19, 0.27], 4, 8),
    ridge(290, 34, 62, [0.26, 0.37, 0.52], 9, 9),
  ];
}
