import { Quaternion, Vector3 } from 'three/webgpu';
import { WRIST } from '../body/gait.js';
import { groundHeight } from '../place/ground-height.js';
import { trees } from '../place/layout.js';
import { placeBeside, pointAt } from '../place/path.js';
import { POOL, strikeAt } from '../place/river-shape.js';

const unit = (v) => {
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
};
const off = (target, direction, far) => unit(direction).map((v, i) => target[i] + v * far);

export const PLANTED = 0.9;

function looking(s, { side = 0, above = 0.58, turn = 0, up = 0, fov = 66 }) {
  const at = placeBeside(s, side);
  const yaw = at.yaw + (turn * Math.PI) / 180;
  const pitch = (up * Math.PI) / 180;
  const from = [at.x, Math.max(pointAt(s).y, groundHeight(at.x, at.z)) + above, at.z];
  return { from, to: [from[0] - Math.sin(yaw) * Math.cos(pitch), from[1] + Math.sin(pitch), from[2] - Math.cos(yaw) * Math.cos(pitch)], fov };
}

function barkView() {
  const tree = trees().near[1];
  const at = placeBeside(7.4, 0.35);
  const away = unit([at.x - tree.x, 0, at.z - tree.z]);
  const face = tree.radius * 1.1 + 0.6;
  const to = [tree.x, tree.y + 0.75, tree.z];
  return { from: [tree.x + away[0] * face, to[1] + 0.05, tree.z + away[2] * face], to, fov: 66 };
}

function fallsSide() {
  const foot = strikeAt(-3.3);
  const to = [foot.x, POOL + 1.25, -foot.u];
  return { from: [foot.x + foot.nx * 3, POOL + 1.2, -(foot.u + foot.nu * 3)], to, fov: 62 };
}

const PLACES = {
  'falls-side': fallsSide,
  mouth: () => looking(5.8, { up: -7 }),
  'cave-back': () => looking(3, { turn: 168, up: 14 }),
  'cave-outside': () => looking(8.4, { turn: 178, up: 6, above: 0.9 }),
  'cave-side': () => looking(9.5, { side: -3.5, turn: -150, up: 4, above: 1.4 }),
  bark: barkView,
  ground: () => looking(9, { side: 0.4, above: 0.5, up: -35, turn: -12 }),
  up: () => looking(9, { up: 25 }),
  side: () => looking(9, { turn: 60, up: -8 }),
};

function atFish(fish, [along, flank, up], far, fov) {
  const pose = [...fish].sort((a, b) => b.position[1] - a.position[1])[0];
  if (!pose) return { from: [0, 1, -18], to: [0, -1, -22], fov };
  const q = new Quaternion().fromArray(pose.quaternion);
  const x = new Vector3(1, 0, 0).applyQuaternion(q);
  const z = new Vector3(0, 0, 1).applyQuaternion(q);
  if (z.z < 0) z.negate();
  const way = x.multiplyScalar(along).addScaledVector(z, flank).add(new Vector3(0, up, 0)).normalize();
  return { from: way.multiplyScalar(far).add(new Vector3(...pose.position)).toArray(), to: pose.position, fov };
}

const FISH = {
  'fish-side': (fish) => atFish(fish, [0, 1, 0.45], 0.7, 52),
  'fish-front': (fish) => atFish(fish, [0.75, 0.65, 0.2], 0.7, 52),
};

export function closeView(name, paw, sun, fish) {
  if (FISH[name]) return FISH[name](fish);
  if (PLACES[name]) return PLACES[name]();
  const [x, y, z] = paw.state.at;
  const ground = y - WRIST[1];
  const middle = [x, ground + 0.06, z - 0.13];
  if (name === 'close') return { from: off(middle, [0.2, 0.75, -0.65], 0.52), to: middle, fov: 47 };
  if (name === 'side-paw') return { from: [x + 0.62, ground + 0.07, middle[2]], to: [x, ground + 0.08, middle[2] + 0.04], fov: 36 };
  if (name === 'against') return { from: off(middle, [-sun.x, 0.16, -sun.z], 0.5), to: middle, fov: 36 };
  if (name === 'forearm') {
    const target = [0, 1, 2].map((i) => paw.state.at[i] * 0.45 + paw.state.elbow[i] * 0.55);
    return { from: off(target, [0.8, 0.45, -0.35], 0.36), to: target, fov: 42 };
  }
  if (name === 'claws') {
    const toes = [x, ground + 0.035, z - 0.27];
    return { from: off(toes, [0.5, 0.55, -0.66], 0.31), to: toes, fov: 42 };
  }
  if (name === 'bare-front') return { from: off(middle, [0.05, 0.6, -0.8], 0.62), to: [x, ground + 0.07, z - 0.06], fov: 36 };
  if (name === 'bare-side') return { from: off(middle, [1, 0.2, 0], 0.75), to: [x, ground + 0.1, z + 0.01], fov: 40 };
  throw new Error(`There is no view called ${name}: use bear, ${Object.keys(PLACES).join(', ')}, close, side-paw, against, forearm, claws, bare-front or bare-side.`);
}
