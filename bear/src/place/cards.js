import { BufferAttribute, DoubleSide, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, Vector3 } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cross, float, floor, fwidth, log2, max, mix, mod, mx_noise_float, normalize, positionGeometry, positionWorld, screenCoordinate, interleavedGradientNoise, sign, smoothstep, texture, time, varying, vec2, vec3, vec4 } from 'three/tsl';
import { frameTick, ownSpeed, sunWorld } from '../picture/frame.js';
import { inView } from '../fur/strands.js';
import { nearEye } from './clear.js';
import { LeafMaterial } from './foliage.js';
import { TREE_HEIGHT } from './layout.js';
import { leanOf } from './bark.js';
import { randomFrom } from './noise.js';
import { offWay } from './path.js';

const CLOSE = 11;

function cardData(cards, wood) {
  const random = randomFrom(61);
  const out = [];
  const byKind = Object.fromEntries(cards.trees.map((t) => [t.name, t.cards]));
  const spot = new Vector3();
  for (const tree of [...wood.near, ...wood.young, ...wood.far]) {
    const own = byKind[tree.kind];
    const away = offWay(tree.x, tree.z);
    const thin = !tree.near && !tree.young && away > 24;
    // Close by, each spray is three smaller ones, so that single twigs show and no card reads as a leaf.
    const parts = away < CLOSE && !tree.young ? 3 : 1;
    const grow = thin ? 1.4 : parts > 1 ? 0.68 : 1.06;
    const lean = leanOf(tree);
    const tint = 0.72 + random() * 0.55;
    const clusters = own.map(() => random());
    own.forEach((card, i) => {
      if (thin && Math.floor(i / 2) % 2) return;
      const at = spot.fromArray(card.at).applyQuaternion(lean).multiplyScalar(tree.size).toArray();
      const u = spot.fromArray(card.u).applyQuaternion(lean).multiplyScalar(tree.size * grow).toArray();
      const v = spot.fromArray(card.v).applyQuaternion(lean).multiplyScalar(tree.size * grow).toArray();
      const outward = spot.set(card.at[0], 0, card.at[2]).applyQuaternion(lean).toArray();
      const long = Math.hypot(...outward) || 1;
      const inner = Math.min(1, long / (0.3 + 2.4 * Math.max(0.12, 1 - card.at[1] / TREE_HEIGHT[tree.kind])));
      for (let k = 0; k < parts; k++) {
        const [a, b] = parts > 1 ? [(random() - 0.5) * 1.5, (random() - 0.5) * 1.5] : [0, 0];
        const centre = [0, 1, 2].map((j) => at[j] + u[j] * a + v[j] * b + [tree.x, tree.y, tree.z][j]);
        if (nearEye(centre, Math.hypot(...u))) continue;
        const dead = random() < 0.035 && inner < 0.85;
        out.push(
          ...centre, parts > 1 ? (card.tile + k * 7) % (cards.across * 2) + Math.floor(card.tile / (cards.across * 2)) * cards.across * 2 : card.tile,
          ...u, clusters[card.cluster % clusters.length] * 6.28,
          ...v, 0.25 + 0.75 * inner * inner,
          outward[0] / long, 0.55, outward[2] / long, dead ? -1 : tint * (0.88 + random() * 0.24),
        );
      }
    });
  }
  return new Float32Array(out);
}

export function cardMesh(cards, wood, colors, normals) {
  const data = cardData(cards, wood);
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
  const sample = texture(colors, where).bias(float(-1.25));
  const level = log2(max(fwidth(where.mul(vec2(wide, high))).length(), 1));
  // Far off the mipmaps thin the needles away; close by a boost would weld them into leaves.
  const alpha = sample.a.mul(max(level.sub(2), 0).mul(0.22).add(1));
  // A fixed threshold would weld the needles, so it changes each picture because TRAA then averages it.
  const noise = interleavedGradientNoise(screenCoordinate.xy.add(frameTick.mul(5.588)));
  const cut = mix(float(0.42), noise, 0.55);

  const bump = texture(normals, where).xyz.mul(2).sub(1);
  const U = varying(normalize(u.xyz));
  const V = varying(normalize(v.xyz));
  const face = normalize(cross(U, V));
  const toward = sign(face.dot(cameraPosition.sub(positionWorld)));
  const own = U.mul(bump.x).add(V.mul(bump.y)).add(face.mul(bump.z.mul(toward)));
  const normal = normalize(mix(own, normalize(varying(out.xyz)), 0.55));

  const shade = varying(v.w);
  const tint = varying(out.w);
  const dead = smoothstep(0, -0.5, tint);
  const hue = mix(vec3(0.34, 0.62, 0.72), vec3(0.82, 0.92, 0.55), smoothstep(0.75, 1.25, tint));
  const grain = mx_noise_float(positionWorld.mul(61)).mul(0.6).add(mx_noise_float(positionWorld.mul(9)).mul(0.5)).add(1).max(0.25);
  const green = sample.rgb.mul(hue).mul(tint.mul(0.52)).mul(grain);
  const color = mix(green, sample.rgb.g.mul(vec3(0.85, 0.5, 0.22)).mul(grain), dead);
  // Otherwise whole sprays glow yellow against the sun like autumn leaves.
  const edge = smoothstep(1, 0.35, sample.a).mul(0.7).add(0.3);
  const material = new LeafMaterial({ color: color.mul(shade.mul(0.7).add(0.3)), normal: inView(normal), thin: shade.mul(grain).mul(edge).mul(0.55).mul(float(1).sub(dead)), open: shade.mul(0.75), glow: [0.8, 1.15, 0.55] });
  material.side = DoubleSide;
  material.positionNode = position;
  material.maskNode = alpha.greaterThan(cut);
  material.maskShadowNode = texture(colors, where).a.mul(level.mul(0.2).add(1)).greaterThan(0.5);
  // Smaller in the shadow maps, or the sun would never find its way through the crowns.
  material.castShadowPositionNode = at.xyz.add(u.xyz.mul(corner.x.mul(0.58))).add(v.xyz.mul(corner.y.mul(0.58)));
  material.colorNode = vec4(color, 1);
  material.normalNode = cameraViewMatrix.mul(vec4(normal, 0)).xyz;
  material.receivedShadowPositionNode = varying(position.add(sunWorld.mul(0.4)));
  material.mrtNode = ownSpeed(position, position);
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { frustumCulled: false, castShadow: true, receiveShadow: true });
  return mesh;
}
