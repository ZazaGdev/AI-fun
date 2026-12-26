import { CapsuleGeometry, CylinderGeometry, Quaternion, Vector3 } from 'three';
import { BOOK } from './book-model.js';
import { PALETTE } from './colours.js';

const UP = new Vector3(0, 1, 0);

// Greyer than the place, or in full sun the fingers run together into one white lump.
const CLOTH = '#9fa7b3';
const SHADE = '#8b93a1';

// Must follow the rake of the grip in gun-model.js, or the fingers float off it or sink in.
const gripFront = (y) => 0.012 - 0.266 * (y + 0.042);

function shapes(kit) {
  const limb = (from, to, radius, hex = CLOTH) => {
    const a = new Vector3(...from);
    const b = new Vector3(...to);
    const way = b.clone().sub(a);
    const geometry = new CapsuleGeometry(radius, way.length(), 5, 14);
    const turn = new Quaternion().setFromUnitVectors(UP, way.clone().normalize());
    geometry.applyQuaternion(turn);
    geometry.translate(...a.add(b).multiplyScalar(0.5).toArray());
    kit.put('paint', geometry, hex);
  };
  const finger = (points, radius, hex) => points.slice(1).forEach((to, i) => limb(points[i], to, radius * (1 - i * 0.06), hex));
  return { limb, finger };
}

export function gunGlove(kit) {
  const { limb, finger } = shapes(kit);
  [0.0086, 0.0083, 0.0074].forEach((radius, i) => {
    const y = -0.029 - i * 0.0176;
    const front = gripFront(y) - radius * 0.7;
    // Far back along the other side of the grip, or only the tips show from the eye and read as three beads.
    finger([[0.022, y + 0.004, front + 0.04], [0.0225, y + 0.001, front + 0.007], [0.012, y, front - 0.001], [-0.012, y - 0.001, front], [-0.0205, y - 0.001, front + 0.015], [-0.0212, y - 0.003, front + 0.034]], radius, i % 2 ? SHADE : CLOTH);
  });
  finger([[0.024, -0.006, 0.052], [0.0235, 0.008, 0.022], [0.0222, 0.013, -0.008], [0.0214, 0.0145, -0.036]], 0.0084, SHADE);
  finger([[0.002, -0.012, 0.07], [-0.015, 0.003, 0.054], [-0.0215, 0.01, 0.028], [-0.0208, 0.012, 0.004]], 0.0095, CLOTH);

  kit.slab('paint', [0.02, -0.04, 0.054], [0.019, 0.072, 0.042], CLOTH, [-0.27, 0.06, 0], 0.009);
  limb([0.015, -0.01, 0.056], [0.001, -0.014, 0.064], 0.0095);
  limb([0.01, -0.052, 0.068], [0.022, -0.068, 0.09], 0.016);
  limb([0.02, -0.064, 0.088], [0.05, -0.108, 0.172], 0.0215);
  kit.put('paint', new CylinderGeometry(0.0305, 0.0315, 0.036, 24), PALETTE.dark, { position: [0.053, -0.11, 0.177], rotation: [2.2, 0, -0.36] });
  kit.put('paint', new CylinderGeometry(0.0335, 0.0335, 0.007, 24), PALETTE.tintDeep, { position: [0.058, -0.117, 0.188], rotation: [2.2, 0, -0.36] });
  limb([0.064, -0.124, 0.2], [0.2, -0.29, 0.54], 0.033, '#c3cbd4');
}

export function bookGlove(kit) {
  const { limb, finger } = shapes(kit);
  const under = -BOOK.high / 2 - 0.009;
  const spine = -BOOK.wide / 2 - 0.008;
  [0.0095, 0.0098, 0.0093, 0.0082].forEach((radius, i) => {
    const z = 0.062 - i * 0.024;
    finger([[0.04, under - 0.004, z + 0.012], [-0.02, under, z], [spine + 0.012, under, z - 0.005], [spine, -0.012, z - 0.006], [spine + 0.004, 0.012, z - 0.006]], radius, i % 2 ? SHADE : CLOTH);
  });
  kit.slab('paint', [0.046, under - 0.008, 0.062], [0.07, 0.024, 0.085], CLOTH, [0.06, 0.2, 0], 0.012);
  finger([[0.066, under - 0.006, 0.09], [0.088, -0.002, 0.098], [0.07, BOOK.high / 2 + 0.008, 0.082], [0.038, BOOK.high / 2 + 0.008, 0.062]], 0.0115, SHADE);
  limb([0.05, under - 0.014, 0.094], [0.064, under - 0.03, 0.128], 0.022);
  limb([0.062, under - 0.028, 0.124], [0.09, -0.1, 0.19], 0.024);
  kit.put('paint', new CylinderGeometry(0.0315, 0.0325, 0.036, 24), PALETTE.dark, { position: [0.093, -0.104, 0.197], rotation: [2.15, 0, -0.4] });
  kit.put('paint', new CylinderGeometry(0.0345, 0.0345, 0.007, 24), PALETTE.tintDeep, { position: [0.098, -0.111, 0.208], rotation: [2.15, 0, -0.4] });
  limb([0.105, -0.12, 0.22], [0.25, -0.29, 0.55], 0.034, '#c3cbd4');
}
