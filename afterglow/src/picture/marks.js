import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, DynamicDrawUsage, Group, IcosahedronGeometry,
  InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { createRandom } from '../sim/random.js';
import { colourOf } from './build.js';
import { PALETTE } from './colours.js';
import { alongPath, createFlight, groundOf, solidsForPieces } from './fall.js';
import { hash } from './hash.js';
import { carriedBy, onWindow, trainAt } from './station/train-layout.js';

const MOST_HITS = 80;
const CHIPS = 5;
const PUFF_LIFE = 0.5;
const LINE_LIFE = 0.16;
const Z = new Vector3(0, 0, 1);

function dent() {
  const positions = [];
  const colours = [];
  const add = (geometry, hex, out) => {
    const source = geometry.toNonIndexed();
    const colour = colourOf(hex);
    for (let i = 0; i < source.attributes.position.count; i++) {
      positions.push(source.attributes.position.getX(i), source.attributes.position.getY(i), out);
      colours.push(colour.r, colour.g, colour.b);
    }
  };
  add(new CircleGeometry(0.046, 11), '#f4f3ef', 0);
  add(new CircleGeometry(0.028, 9), '#6d737c', 0.001);
  add(new CircleGeometry(0.014, 8), '#23272e', 0.002);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
  return geometry;
}

function star() {
  const random = createRandom(31);
  const positions = [];
  const ray = (angle, from, to, wide) => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    positions.push(c * from - s * wide, s * from + c * wide, 0, c * from + s * wide, s * from - c * wide, 0, c * to, s * to, 0);
  };
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2 + random() * 0.4;
    const long = 0.08 + random() * 0.14;
    ray(angle, 0.008, long, 0.0045);
    ray(angle + 0.28, long * 0.4, long * 0.45 + 0.02, 0.003);
  }
  for (let i = 0; i < 9; i++) ray((i / 9) * Math.PI * 2, 0, 0.022 + random() * 0.014, 0.009);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  return geometry;
}

const puffMaterial = () => new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: `
    attribute float shade;
    varying vec2 vUv;
    varying float vShade;
    void main() {
      vUv = uv;
      vShade = shade;
      vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float size = length(instanceMatrix[0].xyz);
      centre.xy += position.xy * size;
      gl_Position = projectionMatrix * centre;
    }
  `,
  fragmentShader: `
    varying vec2 vUv;
    varying float vShade;
    void main() {
      float r = length(vUv - 0.5) * 2.0;
      float soft = smoothstep(1.0, 0.25, r);
      gl_FragColor = vec4(vec3(0.66, 0.62, 0.56) + (vUv.y - 0.5) * 0.2, soft * vShade);
    }
  `,
});

export function createMarks(level, layout) {
  const instanced = (geometry, material, most) => {
    const mesh = new InstancedMesh(geometry, material, most);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    return mesh;
  };
  const dents = instanced(dent(), new MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MOST_HITS);
  const stars = instanced(star(), new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide, transparent: true, opacity: 0.95, depthWrite: false, blending: AdditiveBlending }), MOST_HITS);
  const cracks = instanced(star(), new MeshBasicMaterial({ color: '#4a5560', side: DoubleSide }), MOST_HITS);
  const chips = instanced(new IcosahedronGeometry(1, 0), new MeshStandardMaterial({ color: PALETTE.wall, roughness: 0.9, flatShading: true }), MOST_HITS * CHIPS);
  const shade = new InstancedBufferAttribute(new Float32Array(160), 1).setUsage(DynamicDrawUsage);
  const plane = new PlaneGeometry(1, 1);
  plane.setAttribute('shade', shade);
  const puffs = instanced(plane, puffMaterial(), 160);
  const lines = instanced(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: PALETTE.orange }), 60);
  chips.castShadow = true;
  const group = new Group();
  group.add(dents, stars, cracks, chips, puffs, lines);

  const solids = [false, true].map((open) => solidsForPieces(level, open));
  const ground = groundOf(level);
  const paths = new Map();
  let stamp = null;
  const matrix = new Matrix4();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const size = new Vector3();
  const way = new Vector3();

  function chipsOf(hit, open) {
    if (!paths.has(hit.n)) {
      const random = createRandom(500 + hit.n * 17);
      const normal = new Vector3(...hit.normal);
      paths.set(hit.n, Array.from({ length: CHIPS }, () => {
        const spread = new Vector3(random() - 0.5, random() - 0.2, random() - 0.5);
        return createFlight({
          position: new Vector3(...hit.at).addScaledVector(normal, 0.03),
          quaternion: new Quaternion(),
          velocity: normal.clone().multiplyScalar(0.8 + random() * 1.8).addScaledVector(spread, 2.4),
          spin: spread,
          rate: 12,
          radius: 0.012,
          flat: null,
        }, solids[open ? 1 : 0], ground);
      }));
    }
    return paths.get(hit.n);
  }

  return {
    group,
    update(shown, history) {
      const { fight, time } = shown;
      if (stamp !== history.stamp) {
        stamp = history.stamp;
        paths.clear();
      }
      const count = { dents: 0, stars: 0, chips: 0, puffs: 0, lines: 0 };
      const puff = (at, out, age, wide, strength) => {
        if (age < 0 || age > PUFF_LIFE || count.puffs >= 160) return;
        const k = age / PUFF_LIFE;
        const grown = wide * (0.35 + 0.9 * (1 - (1 - k) ** 3));
        position.set(at[0] + out[0] * k * 0.2, at[1] + out[1] * k * 0.2 + k * 0.05, at[2] + out[2] * k * 0.2);
        puffs.setMatrixAt(count.puffs, matrix.compose(position, quaternion.identity(), size.set(grown, grown, grown)));
        shade.setX(count.puffs++, strength * (1 - k) ** 1.4);
      };

      for (const hit of history.hits.slice(-MOST_HITS)) {
        const age = time - hit.time;
        if (age < 0) continue;
        const at = [...hit.at];
        const onTrain = hit.kind === 'train' || hit.kind === 'door';
        let window = false;
        if (hit.kind === 'stack') {
          const stacks = (when) => level.moving(fight.turnAt === null ? 0 : when - fight.turnAt);
          const then = stacks(hit.time);
          const k = then.findIndex(({ min, max }) => at[0] >= min[0] - 0.01 && at[0] <= max[0] + 0.01);
          if (k >= 0) at[0] += stacks(time)[k].min[0] - then[k].min[0];
        }
        if (onTrain && fight.turnAt !== null) {
          const then = trainAt(level, hit.time - fight.turnAt, fight.opened);
          const now = trainAt(level, time - fight.turnAt, fight.opened);
          const x = at[0] - then.along;
          window = onWindow(layout, x, at[1]);
          at[0] += now.along - then.along;
          if (hit.kind === 'door') at[0] += carriedBy(layout, now.open, x) - carriedBy(layout, then.open, x);
        }
        const glass = hit.kind === 'glass' || window;
        way.set(...hit.normal);
        quaternion.setFromUnitVectors(Z, way);
        position.set(...at).addScaledVector(way, window ? 0.012 : 0.005);
        const spin = new Quaternion().setFromAxisAngle(way, hash(hit.n, 2) * 6);
        matrix.compose(position, quaternion.premultiply(spin), size.set(1, 1, 1));
        if (glass) {
          stars.setMatrixAt(count.stars, matrix);
          position.addScaledVector(way, -0.002);
          cracks.setMatrixAt(count.stars++, matrix.compose(position.setY(position.y - 0.004), quaternion, size));
        } else dents.setMatrixAt(count.dents++, matrix);
        // Books give loose pages instead, in pages.js.
        if (!glass && hit.kind !== 'books') {
          chipsOf(hit, fight.turnAt !== null && hit.time >= fight.turnAt).forEach((path, i) => {
            path.advance(age);
            alongPath(path, age, position, quaternion);
            const r = 0.009 + hash(hit.n, i + 40) * 0.012;
            chips.setMatrixAt(count.chips++, matrix.compose(position, quaternion, size.set(r, r * 0.6, r)));
          });
        }
        for (let i = 0; i < 3; i++) {
          puff([at[0] + (hash(hit.n, i) - 0.5) * 0.08, at[1] + (hash(hit.n, i + 3) - 0.5) * 0.08, at[2] + (hash(hit.n, i + 6) - 0.5) * 0.08], hit.normal, age, 0.2 + i * 0.05, glass ? 0.25 : 0.6);
        }
      }

      for (const fall of history.falls) {
        const age = time - fall.time;
        if (age < 0) continue;
        for (let i = 0; i < 6; i++) {
          const around = hash(fall.n, i) * Math.PI * 2;
          const out = [Math.cos(around) * 0.8 + fall.dir[0], hash(fall.n, i + 9) - 0.3, Math.sin(around) * 0.8 + fall.dir[2]];
          puff([fall.at[0] + out[0] * 0.1, fall.at[1] + out[1] * 0.1, fall.at[2] + out[2] * 0.1], out, age, 0.34 + hash(fall.n, i + 18) * 0.3, 0.8);
        }
        if (age > LINE_LIFE) continue;
        const k = age / LINE_LIFE;
        for (let i = 0; i < 5 && count.lines < 60; i++) {
          const around = (i / 5) * Math.PI * 2 + hash(fall.n, i + 30);
          const across = new Vector3(-fall.dir[2], 0, fall.dir[0]).normalize();
          way.copy(across).multiplyScalar(Math.cos(around)).add(new Vector3(0, Math.sin(around), 0)).addScaledVector(new Vector3(...fall.dir), -0.25).normalize();
          const from = 0.2 + k * 0.5;
          const long = (0.26 + hash(fall.n, i + 50) * 0.3) * (1 - k * 0.8);
          position.set(...fall.at).addScaledVector(way, from + long / 2);
          quaternion.setFromUnitVectors(Z, way);
          const thin = 0.017 * (1 - k * 0.6);
          lines.setMatrixAt(count.lines++, matrix.compose(position, quaternion, size.set(thin, thin, long)));
        }
      }

      dents.count = count.dents;
      stars.count = count.stars;
      cracks.count = count.stars;
      chips.count = count.chips;
      puffs.count = count.puffs;
      lines.count = count.lines;
      for (const mesh of group.children) mesh.instanceMatrix.needsUpdate = true;
      shade.needsUpdate = true;
    },
  };
}
