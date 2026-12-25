import { BufferAttribute, CylinderGeometry, DoubleSide, InstancedBufferGeometry, InstancedInterleavedBuffer, InstancedMesh, InterleavedBufferAttribute, Matrix4, Mesh, MeshStandardNodeMaterial, NoColorSpace, Quaternion, Vector3 } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cross, float, floor, fwidth, log2, max, mix, mod, mx_noise_float, normalWorld, normalize, positionGeometry, positionWorld, sign, smoothstep, texture, time, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { ownSpeed, sunWorld } from '../picture/frame.js';
import { inView } from '../fur/strands.js';
import { LeafMaterial } from './foliage.js';
import { loadModel, loadTexture } from './models.js';
import { randomFrom } from './noise.js';
import { offWay } from './path.js';

const HEIGHT = { a: 18.5, b: 13.5 };
const UP = new Vector3(0, 1, 0);

// Old trunks stand on a flare of roots, which the scan is cut off above.
function flare(geometry, high, wide) {
  const at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const low = Math.max(0, 1 - Math.max(0, y) / high);
    if (!low) continue;
    const turn = Math.atan2(z, x);
    const lobes = Math.max(0, Math.sin(turn * 5 + 1)) ** 2 + 0.6 * Math.max(0, Math.sin(turn * 3 + 4)) ** 2;
    const grow = 1 + low ** 2.5 * wide * (0.3 + lobes);
    at.setXYZ(i, x * grow, y, z * grow);
  }
  geometry.computeVertexNormals();
}

const MOSS = vec3(0.05, 0.075, 0.012);

function barkMaterial(from, mossy) {
  const material = new MeshStandardNodeMaterial({ normalMap: from.normalMap, roughness: 1 });
  material.normalScale.set(2.4, 2.4);
  const patch = mx_noise_float(positionWorld.mul(vec3(5, 1.6, 5))).add(mx_noise_float(positionWorld.mul(17)).mul(0.5));
  const low = smoothstep(2.6, 0.1, positionWorld.y);
  const green = smoothstep(0.55, 0.9, patch.add(low.mul(mossy))).mul(smoothstep(-0.4, 0.5, normalWorld.y.add(patch.mul(0.4))).mul(0.6).add(0.4));
  const grain = mx_noise_float(positionWorld.mul(90)).mul(0.5).add(1);
  const ridges = mx_noise_float(positionWorld.mul(vec3(38, 6, 38))).add(mx_noise_float(positionWorld.mul(vec3(90, 22, 90))).mul(0.6));
  const lichen = smoothstep(0.25, 0.6, mx_noise_float(positionWorld.mul(vec3(11, 7, 11))).add(mx_noise_float(positionWorld.mul(47)).mul(0.5)));
  const skin = mix(texture(from.map).rgb.mul(vec3(1.15, 1.05, 0.95)).mul(ridges.mul(0.9).add(1).max(0.2)), vec3(0.14, 0.16, 0.11).mul(grain), lichen.mul(0.45));
  material.colorNode = mix(skin, MOSS.mul(grain), green);
  material.aoNode = smoothstep(-0.1, 0.9, positionWorld.y.add(patch.mul(0.2))).mul(0.45).add(0.5);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  return material;
}

function placed(mesh, list, sizeOf = (t) => t.size) {
  const m = new Matrix4();
  const turn = new Quaternion();
  list.forEach((tree, i) => {
    const size = sizeOf(tree);
    m.compose(new Vector3(tree.x, tree.y, tree.z), turn.setFromAxisAngle(UP, tree.turn), new Vector3(size, size, size));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return mesh;
}

function cardData(cards, wood) {
  const random = randomFrom(61);
  const out = [];
  const byKind = Object.fromEntries(cards.trees.map((t) => [t.name, t.cards]));
  const all = [...wood.near, ...wood.young, ...wood.far];
  for (const tree of all) {
    const own = byKind[tree.kind];
    const thin = !tree.near && !tree.young && offWay(tree.x, tree.z) > 24;
    const grow = thin ? 1.4 : 1.06;
    const cos = Math.cos(tree.turn);
    const sin = Math.sin(tree.turn);
    const turned = ([x, y, z]) => [x * cos + z * sin, y, z * cos - x * sin];
    const tint = 0.72 + random() * 0.55;
    const clusters = own.map(() => random());
    own.forEach((card, i) => {
      if (thin && Math.floor(i / 2) % 2) return;
      const at = turned(card.at).map((v) => v * tree.size);
      const u = turned(card.u).map((v) => v * tree.size * grow);
      const v = turned(card.v).map((w) => w * tree.size * grow);
      const outward = turned([card.at[0], 0, card.at[2]]);
      const long = Math.hypot(...outward) || 1;
      const inner = Math.min(1, long / (0.3 + 2.4 * Math.max(0.12, 1 - card.at[1] / HEIGHT[tree.kind])));
      out.push(
        at[0] + tree.x, at[1] + tree.y, at[2] + tree.z, card.tile,
        ...u, clusters[card.cluster % clusters.length] * 6.28,
        ...v, 0.25 + 0.75 * inner * inner,
        outward[0] / long, 0.55, outward[2] / long, tint,
      );
    });
  }
  return new Float32Array(out);
}

function cardMesh(data, cards, colors, normals) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const buffer = new InstancedInterleavedBuffer(data, 16);
  ['cardAt', 'cardU', 'cardV', 'cardOut'].forEach((name, i) => geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, i * 4)));
  geometry.instanceCount = data.length / 16;

  const at = attribute('cardAt', 'vec4');
  const u = attribute('cardU', 'vec4');
  const v = attribute('cardV', 'vec4');
  const out = attribute('cardOut', 'vec4');
  const corner = positionGeometry.xy;
  const sway = time.mul(1.1).add(u.w).sin().mul(0.014).add(time.mul(2.7).add(u.w.mul(3)).sin().mul(0.006));
  const position = at.xyz.add(u.xyz.mul(corner.x)).add(v.xyz.mul(corner.y)).add(vec3(sway, sway.mul(0.5), sway.mul(0.6)));

  const [wide, high] = cards.size;
  const inTile = corner.mul(vec2(0.5, -0.5)).add(0.5).clamp(0.004, 0.996);
  const tile = vec2(mod(at.w, cards.across), floor(at.w.div(cards.across)));
  const where = varying(tile.add(inTile).mul(vec2(cards.tile / wide, cards.tile / high)));
  const sample = texture(colors, where);
  const pixels = where.mul(vec2(wide, high));
  const level = log2(max(fwidth(pixels).length(), 1));
  const alpha = sample.a.mul(level.mul(0.2).add(1));

  const bump = texture(normals, where).xyz.mul(2).sub(1);
  const U = varying(normalize(u.xyz));
  const V = varying(normalize(v.xyz));
  const face = normalize(cross(U, V));
  const toward = sign(face.dot(cameraPosition.sub(positionWorld)));
  const own = U.mul(bump.x).add(V.mul(bump.y)).add(face.mul(bump.z.mul(toward)));
  const normal = normalize(mix(own, normalize(varying(out.xyz)), 0.55));

  const shade = varying(v.w);
  const tint = varying(out.w);
  const hue = mix(vec3(0.5, 0.75, 0.8), vec3(1.05, 0.95, 0.55), smoothstep(0.75, 1.25, tint));
  const grain = mx_noise_float(positionWorld.mul(23)).mul(0.6).add(mx_noise_float(positionWorld.mul(7)).mul(0.5)).add(1).max(0.25);
  const color = sample.rgb.mul(hue).mul(tint.mul(0.55)).mul(grain);
  const material = new LeafMaterial({ color: color.mul(shade.mul(0.7).add(0.3)), normal: inView(normal), thin: shade.mul(grain).mul(0.6), open: shade.mul(0.7) });
  material.side = DoubleSide;
  material.alphaTest = 0.5;
  material.positionNode = position;
  // Smaller in the shadow maps, or the sun would never find its way through the crowns.
  material.castShadowPositionNode = at.xyz.add(u.xyz.mul(corner.x.mul(0.72))).add(v.xyz.mul(corner.y.mul(0.72)));
  material.colorNode = vec4(color, alpha);
  material.normalNode = cameraViewMatrix.mul(vec4(normal, 0)).xyz;
  material.receivedShadowPositionNode = varying(position.add(sunWorld.mul(0.4)));
  material.mrtNode = ownSpeed(position, position);
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { frustumCulled: false, castShadow: true, receiveShadow: true });
  return mesh;
}

export async function createTrees(wood) {
  const [parts, cards, colors, normals] = await Promise.all([
    loadModel('fir_trunks'),
    fetch('./models/fir_cards.json').then((answer) => answer.json()),
    loadTexture('./textures/fir_twigs.webp'),
    loadTexture('./textures/fir_twigs_nor.webp', NoColorSpace),
  ]);
  const meshes = [];
  const root = parts.filter((part) => /trunk_[ab]/.test(part.material.name));
  if (root.length !== 2) throw new Error('fir_trunks.glb should hold one trunk for each of its two trees: check the material names in the file.');
  for (const part of parts) {
    const kind = ['a', 'b'].find((k) => part.group === k || part.name === k);
    if (!kind) throw new Error(`The mesh ${part.name} of fir_trunks.glb belongs to no tree: its node or its parent must be named a or b.`);
    const list = wood.near.filter((tree) => tree.kind === kind);
    if (/trunk/.test(part.material.name)) flare(part.geometry, 0.85, kind === 'a' ? 0.45 : 0.9);
    const mossy = /dead/.test(part.material.name) ? 0.1 : 0.55;
    meshes.push(placed(new InstancedMesh(part.geometry, barkMaterial(part.material, mossy), list.length), list));
  }

  const bark = barkMaterial(root[0].material, 0.3);
  // Not the scan's picture, which is laid out for its own trunk and shows as bands when repeated on a plain one.
  const furrows = mx_noise_float(positionWorld.mul(vec3(17, 2.2, 17))).add(mx_noise_float(positionWorld.mul(vec3(46, 7, 46))).mul(0.7));
  bark.colorNode = mix(vec3(0.085, 0.06, 0.042).mul(furrows.mul(0.7).add(1).max(0.15)), MOSS, smoothstep(0.35, 0.8, mx_noise_float(positionWorld.mul(vec3(1.3, 0.5, 1.3)))).mul(0.7));
  bark.normalMap = null;
  for (const kind of ['a', 'b']) {
    const stem = new CylinderGeometry(0.06, 1, 1, 9, 6, true);
    stem.translate(0, 0.5, 0);
    const list = wood.far.filter((tree) => tree.kind === kind);
    const mesh = new InstancedMesh(stem, bark, list.length);
    const m = new Matrix4();
    const turn = new Quaternion();
    list.forEach((tree, i) => {
      m.compose(new Vector3(tree.x, tree.y, tree.z), turn.setFromAxisAngle(UP, tree.turn), new Vector3(tree.radius * 1.15, HEIGHT[kind] * tree.size * 0.93, tree.radius * 1.15));
      mesh.setMatrixAt(i, m);
    });
    Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
    meshes.push(mesh);
  }
  const young = wood.young;
  const stems = new InstancedMesh(new CylinderGeometry(0.06, 1, 1, 6, 1, true).translate(0, 0.5, 0), bark, young.length);
  const m = new Matrix4();
  young.forEach((tree, i) => {
    m.compose(new Vector3(tree.x, tree.y, tree.z), new Quaternion(), new Vector3(tree.radius, HEIGHT[tree.kind] * tree.size * 0.95, tree.radius));
    stems.setMatrixAt(i, m);
  });
  Object.assign(stems, { castShadow: true, receiveShadow: true, frustumCulled: false });
  meshes.push(stems);

  meshes.push(cardMesh(cardData(cards, wood), cards, colors, normals));
  return meshes;
}
