import { BufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { createRandom } from '../../sim/random.js';
import { chamferBox, colourOf } from '../build.js';
import { thrownOnWalls } from '../materials.js';
import { TONES } from './colours.js';

const CREAM = '#f4ecd6';
const FORWARD = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);

// How often each tone comes: the whites and greys carry the room, the deep blues are few.
const COMMON = [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6, 7, 8];

/*
 * Books are gathered row by row and then made into one mesh. `axis` is the way the row runs, `from` and `to` its ends on that
 * axis, `front` where the backs stand on the other one and `out` the side of the row the reader is on.
 */
export function createShelving(seed) {
  const random = createRandom(seed);
  const list = [];
  const between = (a, b) => a + random() * (b - a);

  function add(axis, along, y, across, [wide, high, deep], tone, lean = 0) {
    const position = axis === 'x' ? [along, y, across] : [across, y, along];
    list.push({ position, yaw: axis === 'x' ? 0 : -Math.PI / 2, lean, size: [wide, high, deep], tone });
  }

  function row({ axis = 'x', from, to, y, front, out, most = 0.27 }) {
    let at = from + 0.004;
    let series = 0;
    let tone = 0;
    let high = 0;
    let deep = 0;
    while (at < to - 0.03) {
      if (series <= 0) {
        series = 1 + Math.floor(random() * 6);
        tone = COMMON[Math.floor(random() * COMMON.length)];
        high = between(most - 0.06, most);
        deep = between(0.15, 0.19);
        // A few lying flat, where there is room for them.
        if (random() < 0.07 && to - at > high + 0.02) {
          let top = y;
          for (let k = 0; k < 2 + Math.floor(random() * 3); k++) {
            const thick = between(0.03, 0.05);
            const long = high - k * 0.012;
            const colour = COMMON[Math.floor(random() * COMMON.length)];
            add(axis, at + high / 2, top + thick / 2, front - out * (deep / 2), [long, thick, deep], colour);
            top += thick;
          }
          at += high + 0.012;
          series = 0;
          continue;
        }
      }
      series--;
      const thick = Math.min(between(0.028, 0.062), to - at - 0.002);
      const tall = high * between(0.97, 1);
      if (series === 0 && random() < 0.22 && to - at > thick + 0.11) {
        const lean = between(0.14, 0.3);
        const shift = (Math.sin(lean) * tall) / 2;
        add(axis, at + thick / 2 + shift, y + (Math.cos(lean) * tall + Math.sin(lean) * thick) / 2, front - out * (deep / 2), [thick, tall, deep], tone, lean);
        at += thick + Math.sin(lean) * tall + 0.006;
        continue;
      }
      add(axis, at + thick / 2, y + tall / 2, front - out * (deep / 2 + between(0, 0.008)), [thick, tall, deep], tone);
      at += thick + 0.0015;
    }
  }

  return { row, list };
}

function bookMaterial() {
  const material = new MeshStandardMaterial({ roughness: 0.78, metalness: 0 });
  const cream = colourOf(CREAM);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float pages;\nvarying float vPages;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPages = pages;');
    shader.fragmentShader = `varying float vPages;\n${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${cream.r.toFixed(3)}, ${cream.g.toFixed(3)}, ${cream.b.toFixed(3)}), step(0.99, vPages));`);
  };
  material.customProgramCacheKey = () => 'books';
  return thrownOnWalls(material);
}

let material = null;

export function booksMesh(list) {
  material ??= bookMaterial();
  const geometry = chamferBox(1, 1, 1, 0.07);
  const normal = geometry.attributes.normal;
  // The top of a book is its pages.
  geometry.setAttribute('pages', new BufferAttribute(Float32Array.from({ length: normal.count }, (_, i) => (normal.getY(i) > 0.99 ? 1 : 0)), 1));
  const mesh = new InstancedMesh(geometry, material, list.length);
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const lean = new Quaternion();
  list.forEach((book, i) => {
    quaternion.setFromAxisAngle(UP, book.yaw).multiply(lean.setFromAxisAngle(FORWARD, -book.lean));
    matrix.compose(new Vector3(...book.position), quaternion, new Vector3(...book.size));
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, colourOf(TONES[book.tone]));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'books';
  return mesh;
}
