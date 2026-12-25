import { createSwing } from '../blast/sway.js';
import { HIT } from '../ground/height.js';

const lot = (id, k) => { const v = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };

// Needed because the bend table is in the plant's own axes and every plant stands turned by its own yaw.
export function inPlantAxes([x, z], yaw) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return [x * c - z * s, x * s + z * c];
}

export function createSwaying(pieces, bending) {
  const plants = [];
  return {
    add(id, { hz, stem, crown }) {
      const { at, turn } = pieces.list[id];
      const [dx, dz] = [at[0] - HIT.x, at[2] - HIT.z];
      const r = Math.hypot(dx, dz);
      // Each a little its own, because otherwise a row of trees swings like one.
      const swing = createSwing(r, { hz: hz * (0.86 + 0.28 * lot(id, 1)), damping: 0.22 + 0.08 * lot(id, 2), stem: stem * (0.78 + 0.22 * lot(id, 3)), crown: crown * (0.78 + 0.22 * lot(id, 4)) });
      if (!swing) return;
      const off = Math.atan2(dz, dx) + (lot(id, 5) - 0.5) * 0.4;
      plants.push({ id, swing, way: inPlantAxes([Math.cos(off), Math.sin(off)], 2 * Math.atan2(turn[1], turn[3])), bent: false });
    },
    update(since) {
      for (const one of plants) {
        const angles = since > 0 ? one.swing.at(since) : null;
        if (!angles && !one.bent) continue;
        const [stem, crown] = angles ?? [0, 0];
        const [x, z] = one.way;
        bending.set(one.id, [x * stem, z * stem], [x * crown, z * crown]);
        one.bent = angles !== null;
      }
    },
  };
}
