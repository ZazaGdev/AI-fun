import { Mesh } from 'three/webgpu';
import { clockBefore } from '../picture/frame.js';
import { createBell } from './bell.js';
import { drumMaterial, drums, ironMaterial, moundMaterial, woodMaterial } from './board-look.js';
import { drumGeometry, ironGeometry, moundGeometry, woodGeometry } from './board-shape.js';
import { ringsOf, shownAt } from './counter.js';

function standing(scene, geometry, material) {
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true });
  scene.add(mesh);
}

export function createSignboard(scene, library, signs) {
  standing(scene, woodGeometry(), woodMaterial(library));
  standing(scene, moundGeometry(), moundMaterial(library));
  standing(scene, ironGeometry(), ironMaterial(library));
  standing(scene, drumGeometry(), drumMaterial(signs));
  const bell = createBell(scene);

  const counters = [true, false].map((signed) => ({ signed, value: null, was: null, at: 0, places: null }));

  return {
    update({ board, seconds, now, rung }) {
      [board.counter, seconds].forEach((value, c) => {
        const counter = counters[c];
        if (value !== counter.value) {
          counter.was = counter.value ?? value;
          counter.value = value;
          counter.at = now;
        }
        const places = shownAt(counter.value, counter.at, now, counter.was, counter.signed);
        const rings = ringsOf(counter.signed);
        places.forEach((place, i) => {
          const ring = rings[i];
          let come = (((place - (counter.places?.[i] ?? place)) % ring) + ring) % ring;
          if (come > ring / 2) come -= ring;
          drums.array[c * 3 + i].set(place, come, ring, 0);
        });
        counter.places = places;
      });
      bell.update(rung, now, clockBefore.value);
    },
  };
}
