import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import { brightness, colourAt } from './colours.js';
import { ageAt, along, reachOf } from './trails.js';

const MOST_TRAILS = 48;
const CUTS = 40;

export function createRibbons() {
  const vertices = MOST_TRAILS * (CUTS + 1) * 2;
  const position = new BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(DynamicDrawUsage);
  const colour = new BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(DynamicDrawUsage);
  const side = new BufferAttribute(new Float32Array(vertices), 1).setUsage(DynamicDrawUsage);
  const index = [];
  for (let t = 0; t < MOST_TRAILS; t++) {
    for (let c = 0; c < CUTS; c++) {
      const a = t * (CUTS + 1) * 2 + c * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('colour', colour);
  geometry.setAttribute('side', side);
  geometry.setIndex(index);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    vertexShader: `
      attribute vec3 colour;
      attribute float side;
      varying vec3 vColour;
      varying float vSide;
      varying float vWide;
      void main() {
        vColour = colour;
        vSide = side;
        vWide = abs(side);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColour;
      varying float vSide;
      varying float vWide;
      void main() {
        // Divided here and not before, because a piece that gets narrower is two unlike triangles, and the middle of the trail would bend at each.
        float across = vSide / vWide;
        float core = exp(-across * across * 6.0);
        float halo = max(exp(-across * across * 3.2) - 0.04, 0.0);
        float white = core * min(max(vColour.r, max(vColour.g, vColour.b)) * 0.18, 0.7);
        gl_FragColor = vec4(vColour * (core + halo * 0.16) + white, 1.0);
      }
    `,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh,
    update(trails, time, eye) {
      const live = [];
      for (const trail of trails.values()) {
        const reach = reachOf(trail, time);
        if (reach) live.push([trail, reach]);
      }
      // The youngest first, so that old faint ones are the ones left out.
      live.sort((a, b) => b[0].born - a[0].born);
      const shown = Math.min(MOST_TRAILS, live.length);
      for (let t = 0; t < shown; t++) {
        const [trail, { tail, head }] = live[t];
        const [dx, dy, dz] = trail.dir;
        for (let c = 0; c <= CUTS; c++) {
          // Squared, because the colour changes fastest just behind the bullet.
          const s = head - (head - tail) * (c / CUTS) ** 2;
          const at = along(trail, s);
          const age = ageAt(trail, time, s);
          const to = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
          let sx = dy * to[2] - dz * to[1];
          let sy = dz * to[0] - dx * to[2];
          let sz = dx * to[1] - dy * to[0];
          const long = Math.hypot(sx, sy, sz) || 1;
          const far = Math.hypot(...to);
          const lit = brightness(age);
          const hot = Math.exp(-age * 9);
          // Wide on purpose, because a core under five picture points beads up in the half-size copies of the bloom.
          const wide = Math.max(far * 0.0075, 0.026 + 0.028 * hot) * Math.min(1, 0.25 + far / 3) * Math.min(1, 0.05 + s * 1.5);
          [sx, sy, sz] = [(sx / long) * wide, (sy / long) * wide, (sz / long) * wide];
          const tint = colourAt(trail.by, age);
          const gain = (lit ** 1.35 * 2.2 + hot * 1.8) * Math.min(1, 0.2 + far / 2.5);
          const v = (t * (CUTS + 1) + c) * 2;
          position.setXYZ(v, at[0] - sx, at[1] - sy, at[2] - sz);
          position.setXYZ(v + 1, at[0] + sx, at[1] + sy, at[2] + sz);
          side.setX(v, -wide);
          side.setX(v + 1, wide);
          colour.setXYZ(v, tint[0] * gain, tint[1] * gain, tint[2] * gain);
          colour.setXYZ(v + 1, tint[0] * gain, tint[1] * gain, tint[2] * gain);
        }
      }
      geometry.setDrawRange(0, shown * CUTS * 6);
      for (const attribute of [position, colour, side]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, shown * (CUTS + 1) * 2 * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    },
  };
}
