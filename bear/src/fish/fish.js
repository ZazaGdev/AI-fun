import { BufferAttribute, InstancedBufferGeometry, Mesh, Vector4 } from 'three/webgpu';
import { attribute, clamp, cos, cross, float, floor, instanceIndex, int, mix, positionGeometry, sin, step, uniform, uniformArray, varying, vec3 } from 'three/tsl';
import { ownSpeed } from '../picture/frame.js';
import { FIN_LODS, buildFins } from './fins.js';
import { SPINE, spineInto } from './motion.js';
import { HINGE, LODS, buildBody } from './shape.js';
import { bodyMaterial, finMaterial } from './skin.js';

export const MOST_FISH = 8;
const NEAR = 4;
const N = SPINE.samples;

const vectors = (count) => Array.from({ length: count }, () => new Vector4());

function poseArrays() {
  const made = {
    place: uniformArray(vectors(MOST_FISH), 'vec4'),
    turn: uniformArray(vectors(MOST_FISH), 'vec4'),
    move: uniformArray(vectors(MOST_FISH), 'vec4'),
    spine: uniformArray(vectors(MOST_FISH * N), 'vec4'),
  };
  return made;
}

const now = poseArrays();
const before = poseArrays();
const looks = uniformArray(vectors(MOST_FISH), 'vec4');

const turned = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

function posed(arrays, slot, fin) {
  const place = arrays.place.element(slot);
  const q = arrays.turn.element(slot);
  const move = arrays.move.element(slot);
  const skin = attribute('fishSkin', 'vec4');
  const own = attribute('fishMove', 'vec4');
  let s = positionGeometry.x;
  let y = positionGeometry.y;
  let z = positionGeometry.z;
  let normal = attribute('normal', 'vec3');
  // gape and the rest are in move; the arch is beside the colours, as it needs no past of its own.
  const arch = looks.element(slot).z;
  if (fin) {
    const id = skin.z;
    const flex = own.x;
    const tail = step(id, 0.5);
    const paired = step(3.5, id);
    const beat = sin(move.z.mul(mix(float(1.3), float(1.9), paired)).add(id.mul(1.7)).add(own.y.mul(2.1)).sub(flex.mul(2.4)).add(skin.x.mul(1.5)));
    z = z.add(flex.mul(flex).mul(mix(beat.mul(mix(float(0.014), float(0.022), paired)), move.y, tail)));
    // Cupped and pleated, because a flat fan reads as cut paper.
    const pleat = sin(skin.x.mul(skin.w).mul(Math.PI * 2)).mul(0.0017).add(sin(skin.x.mul(Math.PI)).mul(0.012).mul(float(1).sub(paired)));
    z = z.add(pleat.mul(flex));
    y = y.add(flex.mul(beat).mul(paired).mul(own.y.abs()).mul(0.016));
  } else {
    s = s.add(own.z.mul(move.w));
    y = y.add(own.y.mul(move.w));
    const open = move.x.mul(own.x);
    const [c, k] = [cos(open), sin(open)];
    const [ds, dy] = [s.sub(HINGE.s), y.sub(HINGE.y)];
    s = ds.mul(c).add(dy.mul(k)).add(HINGE.s);
    y = dy.mul(c).sub(ds.mul(k)).add(HINGE.y);
    normal = vec3(normal.x.mul(c).add(normal.y.mul(k)), normal.y.mul(c).sub(normal.x.mul(k)), normal.z);
  }
  const way = clamp(s.sub(SPINE.from).div(SPINE.to - SPINE.from).mul(N - 1), 0, N - 1.001);
  const i = floor(way);
  const base = int(slot).mul(N).add(int(i));
  const at = mix(arrays.spine.element(base), arrays.spine.element(base.add(1)), way.sub(i));
  const past = s.sub(clamp(s, SPINE.from, SPINE.to));
  const [c, k] = [cos(at.z), sin(at.z)];
  const up = arch.negate().mul(clamp(s, SPINE.from, SPINE.to).sub(SPINE.still));
  const [cu, su] = [cos(up), sin(up)];
  const run = past.mul(cu).sub(y.mul(su));
  const local = vec3(at.x.add(c.mul(run)).sub(k.mul(z)), at.w.add(y.mul(cu)).add(past.mul(su)), at.y.add(k.mul(run)).add(c.mul(z)));
  const spun = (n) => {
    const [ax, ay] = [n.x.mul(cu).sub(n.y.mul(su)), n.x.mul(su).add(n.y.mul(cu))];
    return turned(q, vec3(c.mul(ax).sub(k.mul(n.z)), ay, k.mul(ax).add(c.mul(n.z))));
  };
  return {
    world: place.xyz.add(turned(q, local.mul(place.w))),
    normal: spun(normal),
    along: turned(q, vec3(c, 0, k)),
  };
}

function geometryOf(mesh) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.position, 3));
  geometry.setAttribute('normal', new BufferAttribute(mesh.normal, 3));
  geometry.setAttribute('fishSkin', new BufferAttribute(mesh.skin, 4));
  geometry.setAttribute('fishMove', new BufferAttribute(mesh.move, 4));
  geometry.setIndex(new BufferAttribute(mesh.index, 1));
  geometry.instanceCount = 0;
  return geometry;
}

export function createFish(sunColor) {
  const first = uniform(0, 'int').onObjectUpdate(({ object }) => object.userData.first);
  const slot = int(instanceIndex).add(first);
  const materialFor = (fin) => {
    const here = posed(now, slot, fin);
    const was = posed(before, slot, fin);
    const world = varying(here.world);
    const made = {
      world,
      normal: varying(here.normal).normalize(),
      along: varying(here.along),
      skin: varying(attribute('fishSkin', 'vec4')),
      local: varying(positionGeometry),
      look: varying(looks.element(slot)),
    };
    const material = fin ? finMaterial(made, sunColor) : bodyMaterial(made, sunColor);
    material.positionNode = here.world;
    material.mrtNode = ownSpeed(here.world, was.world);
    return material;
  };
  const skin = materialFor(false);
  const fins = materialFor(true);

  const mesh = (geometry, material, order) => {
    const made = new Mesh(geometry, material);
    Object.assign(made, { frustumCulled: false, castShadow: true, receiveShadow: true, renderOrder: order });
    made.userData.first = 0;
    return made;
  };
  const near = [mesh(geometryOf(buildBody(LODS.near)), skin, 0), mesh(geometryOf(buildFins(FIN_LODS.near)), fins, 3)];
  const far = [mesh(geometryOf(buildBody(LODS.far)), skin, 0), mesh(geometryOf(buildFins(FIN_LODS.far)), fins, 3)];
  const meshes = [...near, ...far];

  const last = new Map();
  const write = (arrays, k, pose, lag) => {
    arrays.place.array[k].set(...pose.position, pose.length);
    arrays.turn.array[k].set(...pose.quaternion);
    arrays.move.array[k].set(pose.gape, lag, pose.phase, pose.male);
    const flat = new Float32Array(N * 4);
    spineInto(flat, 0, pose);
    for (let i = 0; i < N; i++) arrays.spine.array[k * N + i].fromArray(flat, i * 4);
  };
  const lagOf = (pose) => -0.05 * Math.cos(pose.phase - 0.5 * 7.5) * (pose.wave / 0.35);

  return {
    meshes,
    show(poses, eye) {
      const far2 = (p) => Math.hypot(p.position[0] - eye.x, p.position[1] - eye.y, p.position[2] - eye.z);
      const sorted = [...poses].sort((a, b) => far2(a) - far2(b)).slice(0, MOST_FISH);
      const close = sorted.filter((p, i) => i < NEAR && far2(p) < 4).length;
      const seen = new Map();
      sorted.forEach((pose, k) => {
        const old = last.get(pose.id) ?? pose;
        write(now, k, pose, lagOf(pose));
        write(before, k, old, lagOf(old));
        looks.array[k].set(pose.kind, pose.seed, pose.arch ?? 0, pose.lying ?? 0);
        seen.set(pose.id, pose);
      });
      last.clear();
      for (const [id, pose] of seen) last.set(id, pose);
      for (const [list, from, count] of [[near, 0, close], [far, close, sorted.length - close]]) {
        for (const one of list) {
          one.userData.first = from;
          one.geometry.instanceCount = count;
          one.visible = count > 0;
        }
      }
    },
    forget() {
      last.clear();
    },
  };
}
