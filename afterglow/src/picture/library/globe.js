import { BufferAttribute, Color, SphereGeometry, Vector3 } from 'three';
import { colourOf } from '../build.js';
import { PALETTE } from '../colours.js';
import { hash } from '../hash.js';
import { ROOM } from './colours.js';

const RADIUS = 0.47;
const LAND = '#f1eee4';
const COAST = '#8598b0';
const SEA = '#aabcd5';
const RAISED = 0.01;

function noise(x, y, z) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  let sum = 0;
  for (let n = 0; n < 8; n++) {
    const [a, b, c] = [n & 1, (n >> 1) & 1, (n >> 2) & 1];
    sum += hash((i + a + 40) * 131 + (j + b + 40), k + c + 40) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  }
  return sum;
}

// Lands of no real world, in shallow relief.
function ball() {
  const geometry = new SphereGeometry(RADIUS, 128, 90);
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 3);
  const at = new Vector3();
  const tone = new Color();
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i);
    const [x, y, z] = [at.x, at.y, at.z].map((each) => each / RADIUS);
    const height = noise(x * 2.7 + 3, y * 2.7, z * 2.7) * 0.66 + noise(x * 6, y * 6 + 7, z * 6) * 0.26 + noise(x * 13, y * 13, z * 13 + 5) * 0.08;
    const land = height > 0.51;
    // Shaded across a band, because a hard edge between corners comes out as stairs.
    const near = Math.max(0, 1 - Math.abs(height - 0.515) / 0.03);
    tone.copy(colourOf(SEA)).lerp(colourOf(LAND), Math.min(1, Math.max(0, (height - 0.495) / 0.04))).lerp(colourOf(COAST), near * 0.7);
    tone.toArray(colours, i * 3);
    if (land) at.multiplyScalar(1 + (RAISED / RADIUS) * Math.min(1, (height - 0.51) * 14));
    position.setXYZ(i, at.x, at.y, at.z);
  }
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function buildGlobe(kit, { min, max }) {
  const [x, z] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
  const middle = max[1] - 0.49;
  kit.turned('satin', x, z, [[0, 0], [0.34, 0], [0.34, 0.035], [0.3, 0.055], [0.07, 0.09], [0.045, 0.4], [0.09, 0.47], [0, 0.5]], ROOM.lacquer, 28);
  kit.put('satin', ball(), null, { position: [x, middle, z], rotation: [0.3, 0.9, 0.2] });
  // The half ring it hangs in, pole to pole.
  const arc = Array.from({ length: 19 }, (_, i) => {
    const angle = -Math.PI / 2 + (i / 18) * Math.PI;
    return [x + Math.cos(angle) * 0.502 * 0.62, middle + Math.sin(angle) * 0.49, z + Math.cos(angle) * 0.502 * 0.78];
  });
  for (let i = 0; i + 1 < arc.length; i++) kit.rod('metal', arc[i], arc[i + 1], 0.011, PALETTE.grey, 8);
  kit.rod('metal', [x, middle - 0.49, z], [x, 0.46, z], 0.016, PALETTE.grey, 8);
}
