import { Vector3 } from 'three/webgpu';
import { PARTS, partOf, worldBoxes } from '../build/parts.js';
import { offsetOf, placeOf, smooth } from '../motion/apart.js';

const SVG = 'http://www.w3.org/2000/svg';
const HIGH = 16;

const NAMES = [
  ['Graphics card', ['card-back', 'card-shroud']],
  ['Liquid cooler, 420 mm radiator', ['radiator']],
  ['Pump block', ['pump-screen', 'pump-coil']],
  ['Rear exhaust fan', ['rear-fan-frame', 'rear-fan-ring']],
  ['Radiator fans', ['top-fan-2'], { minor: true }],
  ['Side intake fans', ['side-fan-1']],
  ['Bottom intake fans', ['bottom-fan-1']],
  ['Processor', ['cpu'], { minor: true }],
  ['Memory', ['memory-2']],
  ['NVMe drives, 1 TB and 2 TB', ['ssd-1'], { minor: true }],
  ['Drive covers', ['m2-cover-2'], { minor: true }],
  ['Motherboard', ['motherboard']],
  ['Power supply, 1200 W', ['power-supply']],
  ['Hard disk, 18 TB', ['disk']],
  ['Top panel', ['top-panel'], { minor: true }],
  ['Glass side panel', ['left-glass'], { minor: true }],
  ['Glass front panel', ['front-glass'], { minor: true }],
  ['Right side panel', ['right-panel'], { minor: true }],
  ['Front light line', ['front-pillar'], { minor: true }],
  ['Front ports', ['port-bar'], { minor: true }],
  ['Case frame', ['case'], { minor: true }],
  ['Back plate', ['card-back'], { of: 'graphics-card' }],
  ['Card board and chip', ['card-board'], { of: 'graphics-card' }],
  ['Heat pipes and base', ['card-base'], { of: 'graphics-card' }],
  ['Fin stack', ['card-fins'], { of: 'graphics-card' }],
  ['Card fans', ['card-fan-3'], { of: 'graphics-card' }],
  ['Shroud', ['card-shroud'], { of: 'graphics-card' }],
  ['Screen cap', ['pump-screen'], { of: 'pump-block' }],
  ['Motor coil and board', ['pump-coil'], { of: 'pump-block' }],
  ['Chamber cover', ['pump-cover'], { of: 'pump-block' }],
  ['Impeller', ['pump-impeller'], { of: 'pump-block' }],
  ['Jet plate', ['pump-jet'], { of: 'pump-block' }],
  ['Copper cold plate', ['pump-plate'], { of: 'pump-block' }],
  ['Light ring', ['rear-fan-ring'], { of: 'rear-fan' }],
  ['Fan screen', ['rear-fan-screen'], { of: 'rear-fan' }],
  ['Fan blades', ['rear-fan-blades'], { of: 'rear-fan' }],
  ['Fan frame', ['rear-fan-frame'], { of: 'rear-fan' }],
];

// A phone's width has room for the main parts' names alone before the lines cross everywhere.
const NARROW = 600;

const NEAR = { 'graphics-card': 17, 'pump-block': 13, 'rear-fan': 13 };

const moved = (part) => Math.max(0, ...part.path.map((s) => s.to), part.parent ? moved(partOf(part.parent)) : 0);
const middleOf = (part) => {
  const boxes = worldBoxes(part, [0, 0, 0]);
  return [0, 1, 2].map((k) => (Math.min(...boxes.map((b) => b[k])) + Math.max(...boxes.map((b) => b[k + 3]))) / 2);
};
const layered = (id) => PARTS.filter((p) => p.parent === id);

export function createLabels(camera) {
  const svg = document.getElementById('labels');
  const make = (kind, parent) => parent.appendChild(document.createElementNS(SVG, kind));
  const entries = NAMES.map(([text, ids, more = {}]) => {
    const group = make('g', svg);
    const line = make('line', group);
    const dot = make('circle', group);
    dot.setAttribute('r', '2.2');
    const words = make('text', group);
    words.textContent = text;
    group.style.display = 'none';
    const parts = ids.map(partOf);
    // The case frame never moves, so it counts as stopped when the last of the others has.
    const done = Math.max(...parts.map(moved)) || Math.max(...PARTS.map(moved));
    return { group, line, dot, words, parts, middles: parts.map(middleOf), done, wide: 0, spot: 0, ...more };
  });

  let on = true;
  let hidden = false;
  const point = new Vector3();
  const place = (world) => {
    point.set(world[0] / 100, world[1] / 100, world[2] / 100).project(camera);
    return point.z < 1 ? [((point.x + 1) / 2) * innerWidth, ((1 - point.y) / 2) * innerHeight] : null;
  };
  const apartBy = (group, share) => camera.position.distanceTo(point.set(...placeOf(partOf(group), share).map((v) => v / 100)));

  const update = (share) => {
    svg.toggleAttribute('hidden', !on || hidden);
    if (!on || hidden) return;
    const near = Object.fromEntries(Object.entries(NEAR).map(([id, far]) => [id, apartBy(id, share) < far && layered(id).some((p) => Math.hypot(...offsetOf(p, share)) > 0)]));
    const taken = [];
    const bar = document.getElementById('bar');
    if (!bar.hidden) {
      const { left, top, right, bottom } = bar.getBoundingClientRect();
      taken.push([left, top, right, bottom]);
    }
    const anchors = [];
    const shown = [];
    for (const entry of entries) {
      // From near by the other parts are only background, and their names would crowd the layers.
      const crowded = entry.minor && innerWidth < NARROW;
      const wanted = entry.of ? near[entry.of] : !crowded && !Object.values(near).some(Boolean);
      const seen = wanted ? smooth(entry.done, entry.done + 0.04, share) * smooth(0.2, 0.3, share) : 0;
      let anchor = null;
      if (seen > 0.01) {
        const at = entry.parts.map((part, i) => placeOf(part, share).map((v, k) => v + entry.middles[i][k]));
        anchor = place([0, 1, 2].map((k) => at.reduce((sum, p) => sum + p[k], 0) / at.length));
      }
      if (!anchor || anchor[0] < 0 || anchor[0] > innerWidth || anchor[1] < 0 || anchor[1] > innerHeight) {
        entry.group.style.display = 'none';
        continue;
      }
      anchors.push(anchor);
      shown.push({ entry, anchor, seen });
    }
    const free = ([a, b, c, d]) => a >= 4 && b >= 4 && c <= innerWidth - 4 && d <= innerHeight - 4 && !taken.some(([e, f, g, h]) => a < g && c > e && b < h && d > f);
    for (const { entry, anchor: [x, y], seen } of shown) {
      entry.group.style.display = '';
      entry.group.style.opacity = seen;
      entry.wide ||= entry.words.getComputedTextLength() || entry.words.textContent.length * 7;
      const side = x < innerWidth / 2 ? -1 : 1;
      const spots = [30, 60, 110, 170].flatMap((dx) => [-28, 28, -56, 56, 0, -90, 90].flatMap((dy) => [[side * dx, dy], [-side * dx, dy]]));
      const boxOf = ([dx, dy]) => {
        const left = dx < 0 ? x + dx - entry.wide : x + dx;
        return [left - 3, y + dy - HIGH / 2 - 2, left + entry.wide + 3, y + dy + HIGH / 2 + 2];
      };
      const clear = (spot) => {
        const box = boxOf(spot);
        return free(box) && !anchors.some(([u, v]) => u > box[0] && u < box[2] && v > box[1] && v < box[3]);
      };
      // The place of the last picture first, so that a label does not hop about while the eye moves.
      const found = [spots[entry.spot], ...spots].find(clear);
      if (!found) {
        entry.group.style.display = 'none';
        continue;
      }
      entry.spot = spots.indexOf(found);
      taken.push(boxOf(found));
      const [dx, dy] = found;
      entry.line.setAttribute('x1', x);
      entry.line.setAttribute('y1', y);
      entry.line.setAttribute('x2', x + dx - Math.sign(dx) * 5);
      entry.line.setAttribute('y2', y + dy);
      entry.dot.setAttribute('cx', x);
      entry.dot.setAttribute('cy', y);
      entry.words.setAttribute('x', x + dx);
      entry.words.setAttribute('y', y + dy);
      entry.words.setAttribute('dominant-baseline', 'middle');
      entry.words.setAttribute('text-anchor', dx < 0 ? 'end' : 'start');
    }
  };

  return {
    update,
    toggle: () => { on = !on; },
    on: () => on,
    hide: (value) => { hidden = value; },
  };
}
