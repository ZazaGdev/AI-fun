import {
  BackSide, BufferAttribute, BufferGeometry, CapsuleGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Quaternion, Vector3,
} from 'three';
import { colourOf } from './build.js';
import { PALETTE } from './colours.js';
import { along, TRAIL, trailAt } from './history.js';
import { lifted } from './materials.js';

const MOST = 40;
const CUTS = 14;
const HALF_WIDE = { bot: 0.036, player: 0.03 };
const SLUG = { long: 0.15, radius: 0.028 };

export function createTrails() {
  const vertices = MOST * (CUTS + 1) * 2;
  const position = new BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(DynamicDrawUsage);
  const colour = new BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(DynamicDrawUsage);
  const index = [];
  for (let t = 0; t < MOST; t++) {
    for (let c = 0; c < CUTS; c++) {
      const a = t * (CUTS + 1) * 2 + c * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', colour);
  geometry.setIndex(index);
  const ribbons = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, transparent: true, opacity: 0.93, depthWrite: false }));
  ribbons.frustumCulled = false;

  const shape = new CapsuleGeometry(1, 2.4, 4, 12);
  shape.rotateX(Math.PI / 2);
  shape.scale(1, 1, 1 / 4.4);
  const theirs = new InstancedMesh(shape, lifted(new MeshStandardMaterial({ color: PALETTE.orange, roughness: 0.3 }), 0.5), MOST);
  const ours = new InstancedMesh(shape, new MeshStandardMaterial({ color: PALETTE.black, roughness: 0.25, metalness: 0.4 }), MOST);
  const edge = new InstancedMesh(shape, new MeshBasicMaterial({ color: PALETTE.tealEdge, side: BackSide }), MOST);
  // Orange before an orange figure is lost, so theirs wear a pale rim.
  const halo = new InstancedMesh(shape, new MeshBasicMaterial({ color: '#fff4e6', side: BackSide }), MOST);
  for (const mesh of [theirs, ours, edge, halo]) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  }
  const group = new Group();
  group.add(ribbons, theirs, ours, edge, halo);

  const tint = { bot: colourOf(PALETTE.orange), player: colourOf(PALETTE.teal) };
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const at = new Vector3();
  const way = new Vector3();
  const size = new Vector3();
  const FORWARD = new Vector3(0, 0, 1);

  return {
    group,
    // `point` is how wide one picture point is at a metre, so that nothing gets thinner than can be seen.
    update(history, time, eye, point) {
      const live = [];
      for (const trail of history.trails.values()) {
        const reach = trailAt(trail, time);
        if (reach) live.push([trail, reach]);
      }
      live.sort((a, b) => b[0].born - a[0].born);
      const shown = Math.min(MOST, live.length);
      const count = { bot: 0, player: 0 };
      for (let t = 0; t < shown; t++) {
        const [trail, { head, tail, fade, flying }] = live[t];
        const [dx, dy, dz] = trail.dir;
        const rgb = tint[trail.by];
        for (let c = 0; c <= CUTS; c++) {
          const s = tail + (head - tail) * (c / CUTS);
          const p = along(trail, s);
          const to = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
          let sx = dy * to[2] - dz * to[1];
          let sy = dz * to[0] - dx * to[2];
          let sz = dx * to[1] - dy * to[0];
          const long = Math.hypot(sx, sy, sz) || 1;
          const far = Math.hypot(...to);
          const taper = Math.max(0, 1 - (head - s) / TRAIL.long) ** 1.4;
          // Near the eye a trail is narrowed, or one passing by would cover the picture.
          const wide = Math.max(HALF_WIDE[trail.by], far * point * 1.4) * taper * fade * Math.min(1, 0.3 + far / 4);
          [sx, sy, sz] = [(sx / long) * wide, (sy / long) * wide, (sz / long) * wide];
          const v = (t * (CUTS + 1) + c) * 2;
          position.setXYZ(v, p[0] - sx, p[1] - sy, p[2] - sz);
          position.setXYZ(v + 1, p[0] + sx, p[1] + sy, p[2] + sz);
          colour.setXYZ(v, rgb.r, rgb.g, rgb.b);
          colour.setXYZ(v + 1, rgb.r, rgb.g, rgb.b);
        }
        if (!flying) continue;
        const p = along(trail, head);
        const far = Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]);
        const radius = Math.max(SLUG.radius, far * point * 1.8) * Math.min(1, 0.45 + far / 3);
        const long = Math.max(SLUG.long, radius * 4.4);
        turn.setFromUnitVectors(FORWARD, way.set(dx, dy, dz));
        at.set(...p).addScaledVector(way, -long * 0.3);
        matrix.compose(at, turn, size.set(radius, radius, long));
        const rim = radius + Math.max(0.005, far * point * (trail.by === 'bot' ? 1.3 : 0.9));
        const [body, outline] = trail.by === 'bot' ? [theirs, halo] : [ours, edge];
        body.setMatrixAt(count[trail.by], matrix);
        outline.setMatrixAt(count[trail.by]++, matrix.compose(at, turn, size.set(rim, rim, long * 1.12)));
      }
      geometry.setDrawRange(0, shown * CUTS * 6);
      for (const attribute of [position, colour]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, shown * (CUTS + 1) * 2 * 3);
        attribute.needsUpdate = true;
      }
      theirs.count = count.bot;
      ours.count = count.player;
      edge.count = count.player;
      halo.count = count.bot;
      for (const mesh of [theirs, ours, edge, halo]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
