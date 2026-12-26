import { CatmullRomCurve3, ConeGeometry, Matrix4, Mesh, MeshStandardNodeMaterial, TubeGeometry, Vector3 } from 'three/webgpu';
import { float, mix, mx_noise_float, positionGeometry, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new Vector3(0, 1, 0);

// Seen from the eyes only the corners of the lower jaw clear the muzzle, so it is wider than a bear's own.
const LIP = [[-0.084, -0.15, -0.09], [-0.09, -0.096, -0.15], [-0.076, -0.104, -0.212], [-0.044, -0.12, -0.248], [0, -0.126, -0.258], [0.044, -0.12, -0.248], [0.076, -0.104, -0.212], [0.09, -0.096, -0.15], [0.084, -0.15, -0.09]];
const LOWER_TEETH = [[0.22, 0.008], [0.27, 0.018], [0.33, 0.008], [0.39, 0.007], [0.61, 0.007], [0.67, 0.008], [0.73, 0.018], [0.78, 0.008]];
const UPPER_TEETH = [[-0.064, -0.17, -0.19, 0.022], [0.064, -0.17, -0.19, 0.022], [-0.066, -0.168, -0.168, 0.01], [0.066, -0.168, -0.168, 0.01]];

function tooth([x, y, z], length, way) {
  const cone = new ConeGeometry(length * 0.24, length, 7, 3);
  cone.translate(0, length / 2, 0);
  if (way < 0) cone.rotateX(Math.PI);
  return cone.translate(x, y, z);
}

const tube = (points, radius) => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 48, radius, 10);

function ivory() {
  const material = new MeshStandardNodeMaterial();
  material.colorNode = mix(vec3(0.5, 0.3, 0.09), vec3(0.85, 0.66, 0.34), mx_noise_float(positionGeometry.div(0.004)).mul(0.5).add(0.5));
  material.roughnessNode = float(0.55);
  return material;
}

function lipSkin() {
  const material = new MeshStandardNodeMaterial();
  material.colorNode = mix(vec3(0.012, 0.007, 0.006), vec3(0.05, 0.018, 0.016), mx_noise_float(positionGeometry.div(0.006)).mul(0.5).add(0.5));
  material.roughnessNode = float(0.62);
  return material;
}

export function chinShape() {
  return tube(LIP.map(([x, y, z]) => [x * 1.04, y - 0.018, z + 0.008]), 0.021);
}

const mesh = (geometry, material) => {
  const made = new Mesh(geometry, material);
  made.matrixAutoUpdate = false;
  made.frustumCulled = false;
  return made;
};

export function createJaws() {
  const curve = new CatmullRomCurve3(LIP.map((p) => new Vector3(...p)));
  const lip = mesh(tube(LIP, 0.0062), lipSkin());
  const lower = mesh(mergeGeometries(LOWER_TEETH.map(([t, length]) => tooth(curve.getPoint(t).addScaledVector(UP, 0.004).toArray(), length, 1))), ivory());
  const upper = mesh(mergeGeometries(UPPER_TEETH.map(([x, y, z, length]) => tooth([x, y, z], length, -1))), lower.material);
  return { lip, lower, upper };
}

const about = (pivot, turn, up, wide = 1) => new Matrix4().makeTranslation(pivot[0], pivot[1] + up, pivot[2])
  .multiply(new Matrix4().makeScale(wide, 1, 1))
  .multiply(new Matrix4().makeRotationX(turn))
  .multiply(new Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));

export const upperMove = (nod, { lift, open }) => about([0, -0.17, -0.05], 0.5 * lift + 0.04 * open * lift, nod + 0.008 * lift, 1 - 0.14 * lift);
export const lowerMove = (nod, { lift, open }) => about([0, -0.1, -0.08], -0.9 * (1 - lift) + lift * (0.05 - 0.3 * open), nod, 0.78 + 0.3 * open);
