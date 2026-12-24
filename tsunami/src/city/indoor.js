import { MeshStandardNodeMaterial } from 'three/webgpu';
import { float, normalize, positionWorld, sin, smoothstep, texture, transformNormalToView, uniform, vec2, vec3 } from 'three/tsl';
import { randomFrom } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';
import { GONE } from './pieces.js';
import { createWriter } from './writer.js';

// The solver keeps strong buildings closed, so the water in their torn-out ground floors is a plane of its own.
export function createIndoor({ pieces, buildings, show, materials, fields }) {
  const material = new MeshStandardNodeMaterial();
  const nodes = pieces.nodes();
  const now = uniform(0);
  material.positionNode = nodes.position();
  const p = positionWorld;
  const slow = vec2(sin(p.z.mul(0.7).add(now.mul(0.5))), sin(p.x.mul(0.6).sub(now.mul(0.4)))).mul(0.25);
  const one = texture(fields.chop, p.xz.add(slow).div(3.1).add(now.mul(0.013))).toVar();
  const scum = texture(fields.chop, p.xz.add(slow.mul(3)).div(6.7)).a.toVar();
  const foam = smoothstep(0.42, 0.62, scum.add(one.r.mul(0.25)));
  material.colorNode = vec3(0.095, 0.074, 0.05).mul(scum.mul(0.25).add(1)).add(vec3(0.24, 0.2, 0.15).mul(foam));
  material.roughnessNode = float(0.12).add(foam.mul(0.6));
  material.metalnessNode = float(0);
  material.normalNode = transformNormalToView(normalize(vec3(one.y.mul(-0.035), 1, one.z.mul(-0.035))));

  const water = createWriter();
  const junk = createWriter();
  const of = new Map();
  for (const b of buildings.filter((one2) => one2.hall)) {
    const random = randomFrom(b.id + 900);
    const middle = [(b.x0 + b.x1) / 2, b.ground, (b.z0 + b.z1) / 2];
    const [hx, hz] = [(b.x1 - b.x0) / 2 - 0.22, (b.z1 - b.z0) / 2 - 0.22];
    const add = (kind) => pieces.add({ kind, at: middle, size: [hx * 2, 0.1, hz * 2], building: b.id, state: GONE });
    const [plane, things] = [add('indoor water'), add('indoor rubbish')];
    water.set({ piece: plane, middle, color: [1, 1, 1], kind: 0, shade: 0.6 });
    water.box([middle[0] - hx, b.ground - 0.01, middle[2] - hz], [middle[0] + hx, b.ground, middle[2] + hz], 'Y');
    junk.set({ piece: things, middle, kind: KIND.planks, shade: 0.6 });
    for (let k = 0; k < 70; k++) {
      const edge = random() < 0.5 ? (random() < 0.5 ? -1 : 1) * (0.7 + random() * 0.28) : random() * 2 - 1;
      const [x, z] = random() < 0.5 ? [edge * hx, (random() * 2 - 1) * hz] : [(random() * 2 - 1) * hx, edge * hz];
      const [long, turn, wide] = [0.15 + random() ** 2 * 1.1, random() * 6.283, 0.03 + random() * 0.07];
      const [c, s] = [Math.cos(turn) * long / 2, Math.sin(turn) * long / 2];
      const [nx, nz] = [-Math.sin(turn) * wide, Math.cos(turn) * wide];
      const [cx, cz] = [Math.min(hx - 0.5, Math.max(0.5 - hx, x)) + middle[0], Math.min(hz - 0.5, Math.max(0.5 - hz, z)) + middle[2]];
      const tone = 0.5 + random();
      junk.set({ color: k % 9 ? [0.25 * tone, 0.2 * tone, 0.14 * tone] : [0.5, 0.5, 0.47] });
      const y = b.ground + 0.02;
      junk.quad([[cx - c - nx, y, cz - s - nz], [cx + c - nx, y, cz + s - nz], [cx + c + nx, y + 0.012, cz + s + nz], [cx - c + nx, y + 0.012, cz - s + nz]], [0, 1, 0]);
    }
    of.set(b.id, [plane, things]);
  }
  show(water, material, { shadow: false, reach: 170 });
  show(junk, materials.solid, { shadow: false, reach: 90 });
  return { of, update: (time) => { now.value = time; } };
}
