import { LatheGeometry, SphereGeometry, Vector2 } from 'three';

// The parts of a wooden artist's figure. Each is convex, which is what lets it be cut into solid pieces. The coarse form of
// a part is the one that is cut, so that what comes off it has corners and flat faces.
const lathe = (profile, sides) => new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), sides);

function capsule(long, top, bottom, coarse) {
  const h = long / 2;
  return lathe([
    [0, -h], [bottom * 0.72, -h + bottom * 0.3], [bottom, -h + bottom],
    [top, h - top], [top * 0.72, h - top * 0.3], [0, h],
  ], coarse ? 7 : 14);
}

function ellipsoid(x, y, z, shape = null, across = 20, down = 14) {
  const geometry = new SphereGeometry(1, across, down);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const p = [position.getX(i), position.getY(i), position.getZ(i)];
    const [px, py, pz] = shape ? shape(...p) : p;
    position.setXYZ(i, px * x, py * y, pz * z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const round = (coarse, across, down) => (coarse ? [9, 6] : [across, down]);

export const LENGTHS = { upper: 0.29, fore: 0.27, thigh: 0.43, shin: 0.42 };

export const PARTS = {
  head: (coarse) => ellipsoid(0.104, 0.132, 0.114, (x, y, z) => [x * (1 + 0.1 * y), y, z * (1 + 0.06 * y)], ...round(coarse, 20, 14)),
  neck: (coarse) => ellipsoid(0.042, 0.05, 0.042, null, ...round(coarse, 12, 8)),
  chest: (coarse) => {
    const geometry = lathe([[0, -0.142], [0.09, -0.128], [0.128, -0.08], [0.163, 0.02], [0.18, 0.082], [0.164, 0.122], [0.105, 0.146], [0, 0.152]], coarse ? 9 : 20);
    geometry.scale(1, 1, 0.62);
    geometry.computeVertexNormals();
    return geometry;
  },
  belly: (coarse) => ellipsoid(0.098, 0.068, 0.076, null, ...round(coarse, 16, 10)),
  hips: (coarse) => ellipsoid(0.138, 0.09, 0.094, (x, y, z) => [x * (1 + 0.08 * y), y, z], ...round(coarse, 20, 14)),
  ball: (coarse) => ellipsoid(1, 1, 1, null, ...round(coarse, 14, 10)),
  upper: (coarse) => capsule(LENGTHS.upper - 0.07, 0.047, 0.036, coarse),
  fore: (coarse) => capsule(LENGTHS.fore - 0.052, 0.04, 0.029, coarse),
  hand: (coarse) => ellipsoid(0.036, 0.056, 0.027, null, ...round(coarse, 12, 10)),
  thigh: (coarse) => capsule(LENGTHS.thigh - 0.09, 0.072, 0.05, coarse),
  shin: (coarse) => capsule(LENGTHS.shin - 0.07, 0.052, 0.034, coarse),
  foot: (coarse) => ellipsoid(0.05, 0.036, 0.108, (x, y, z) => [x, Math.max(y, -0.72), z], ...round(coarse, 20, 14)),
};

export const BREAKS = { head: 13, chest: 17, belly: 8, hips: 12, upper: 7, fore: 6, thigh: 9, shin: 8, neck: 2, ball: 3, hand: 2, foot: 3 };
export const LARGE = new Set(['head', 'chest', 'belly', 'hips', 'upper', 'fore', 'thigh', 'shin']);
