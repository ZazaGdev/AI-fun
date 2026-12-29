import { BufferGeometry, CircleGeometry, Color, Float32BufferAttribute, Group, Matrix4, Mesh, PointLight, Vector3 } from 'three/webgpu';
import { BLUE } from '../look/materials.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { joined } from './instances.js';
import { batch, circleHole, extrude, lathe, polygon, ribbon, roundedShape, box } from './kit.js';

const BLADES = 9;
const FACE = 14;

// Swept blades with a little thickness, so that their edges take a highlight.
export function bladeGeometry(root, tip, blades = BLADES) {
  const [across, along] = [10, 12];
  const pitch = (Math.PI * 2) / blades;
  const position = [];
  const point = (blade, i, j, side) => {
    const s = i / along;
    const u = j / across - 0.5;
    const r = root + (tip - root) * s;
    const wide = pitch * (0.9 + 0.12 * Math.sin(Math.PI * Math.min(1, s * 1.15))) * (1 - 0.3 * s ** 6);
    const angle = blade * pitch + 0.62 * s ** 1.3 + u * wide;
    const z = -u * (8 - 2 * s) - 0.5 + Math.cos(u * Math.PI) * 1.1 + side * (0.95 - 0.5 * s) * (1 - (2 * u) ** 8);
    return [r * Math.cos(angle), r * Math.sin(angle), z];
  };
  const quad = (a, b, c, d) => position.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let k = 0; k < blades; k++) {
    for (let i = 0; i < along; i++) {
      for (let j = 0; j < across; j++) {
        for (const side of [1, -1]) {
          const q = [point(k, i, j, side), point(k, i + 1, j, side), point(k, i + 1, j + 1, side), point(k, i, j + 1, side)];
          quad(...(side > 0 ? q : q.reverse()));
        }
      }
    }
    for (let i = 0; i < along; i++) {
      for (const j of [0, across]) quad(point(k, i, j, 1), point(k, i, j, -1), point(k, i + 1, j, -1), point(k, i + 1, j, 1));
    }
    for (let j = 0; j < across; j++) quad(point(k, along, j, 1), point(k, along, j, -1), point(k, along, j + 1, -1), point(k, along, j + 1, 1));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  const smooth = mergeVertices(geometry);
  smooth.computeVertexNormals();
  return smooth;
}

function frameParts(materials, spec) {
  const { size, long, deep, hole, cut, screws } = spec;
  const h = size / 2;
  // Longer along the row than across, so that neighbours meet with no end face showing, as interlocked ones do.
  const l = long / 2;
  const edge = h - 1.4;
  const frame = batch(materials);
  const ring = batch(materials);

  const body = roundedShape(-l, -h, l, h, 2.5);
  body.holes.push(circleHole(0, 0, hole / 2));
  frame.add('plastic', extrude(body, deep, 1.2, 48));
  // The lip of the duct, a fine edge that draws the circle on the dark face.
  frame.add('gloss', lathe([[hole / 2 - 0.2, FACE - 4], [hole / 2 - 0.2, FACE + 0.3], [hole / 2 + 1.6, FACE + 0.8], [hole / 2 + 2.6, FACE - 0.2]], 96));

  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const corner = [[sx * (l - 1), sy * (cut + 4)], [sx * (l - 1), sy * (h - 4)], [sx * (l - 4), sy * (h - 1)], [sx * (cut + 4), sy * (h - 1)]];
    ring.add('gloss', extrude(polygon(sx * sy > 0 ? corner : corner.reverse()), 2, 0.6), { at: [0, 0, FACE + 0.2] });
    const at = [(sx * screws) / 2, (sy * screws) / 2];
    ring.screw([...at, FACE + 1.2], [0, 0, 1], 2.9, 'slot');
    frame.add('rubber', box(13, 13, 2, 1), { at: [sx * (h - 8), sy * (h - 8), -FACE - 0.4] });
  }

  const z = FACE + 0.9;
  for (const s of [1, -1]) {
    const run = (inset) => [[-(l - inset), s * (cut - inset * 0.4)], [-(cut - inset * 0.4), s * (h - inset)], [cut - inset * 0.4, s * (h - inset)], [l - inset, s * (cut - inset * 0.4)]];
    ring.add('blueLine', ribbon(run(h - edge).map((p) => [...p, z]), 3.1, [0, 0, 1]));
    ring.add('blueDim', ribbon(run(5.2).map((p) => [...p, z - 0.5]), 1.1, [0, 0, 1]));
    ring.add('rubber', ribbon(run(3.2).map((p) => [...p, z - 0.6]), 1.8, [0, 0, 1]));

    // The two lines on the side step out and back once for each fan.
    const out = s * (h + 0.35);
    frame.add('diffuser', box(long - 3, 0.3, 19, 0.1), { at: [0, s * (h + 0.05), 0] });
    for (const d of [1, -1]) {
      const path = [[-l + 0.4, 5.5], [-0.46 * h, 5.5], [-0.36 * h, 11.2], [0.36 * h, 11.2], [0.46 * h, 5.5], [l - 0.4, 5.5]];
      frame.add('blueLine', ribbon(path.map(([a, deepness]) => [a, out, d * deepness]), 2.8, [0, s, 0]));
      frame.add('blueDim', ribbon(path.map(([a, deepness]) => [a, out, d * (deepness - 3.4)]), 0.9, [0, s, 0]));
    }
  }

  frame.add('matte', lathe([[0, -13], [25, -13], [26, -12], [26, -9], [0, -9]]));
  for (let k = 0; k < 4; k++) {
    const turn = (k * Math.PI) / 2 + Math.PI / 4;
    const strut = polygon([[22, -3], [hole / 2 + 1, 5], [hole / 2 + 1, 10], [22, 2.5]]);
    frame.add('plastic', extrude(strut, 3, 0.8), { at: [0, 0, -10.5], turn: [0, 0, turn] });
  }
  return { frame, ring };
}

function rotorParts(materials, spec) {
  const rotor = batch(materials);
  rotor.add('blade', bladeGeometry(spec.hub / 2 - 1.5, spec.hole / 2 - 0.65));
  rotor.add('gloss', lathe([[0, -8], [23, -8], [24, -7], [24, 8], [23.2, 9], [0, 9]], 64));
  return rotor;
}

function screenParts(materials, spec) {
  const screen = batch(materials);
  const r = spec.screen / 2;
  screen.add('gloss', lathe([[r + 0.2, 9], [r + 3.6, 9], [r + 3.7, 12.2], [r + 2.8, 13.6], [r + 0.8, 14], [r + 0.2, 13.2]], 72));
  screen.add('nickel', lathe([[r + 0.1, 12.4], [r + 0.55, 13.3], [r + 1.1, 13.9], [r + 0.4, 14.05], [r - 0.1, 13.3]], 72));
  screen.add('slot', lathe([[0, 9], [r + 0.3, 9], [r + 0.3, 12.4], [0, 12.4]], 72));
  return screen;
}

export function createFans(materials, screenMaterial, instances) {
  const templates = new Map();
  const template = (spec) => {
    if (!templates.has(spec)) {
      const { frame, ring } = frameParts(materials, spec);
      const layers = { frame: frame.into(), ring: ring.into(), rotor: rotorParts(materials, spec).into(), screen: screenParts(materials, spec).into() };
      const disc = new Mesh(new CircleGeometry(spec.screen / 2, 64), screenMaterial);
      disc.castShadow = false;
      templates.set(spec, { ...layers, disc, body: joined(layers.frame, layers.ring, layers.screen) });
    }
    return templates.get(spec);
  };

  // Turns the fan's own directions (face +z, row +x) to the case's, and the picture on the hub upright.
  return function fan({ spec, normal, row }, screenUp, { shared }) {
    const from = template(spec);
    const axis = (name) => new Vector3(...['x', 'y', 'z'].map((k) => (name[1] === k ? (name[0] === '-' ? -1 : 1) : 0)));
    const n = axis(normal);
    const a = axis(`+${row}`);
    const turn = new Matrix4().makeBasis(a, n.clone().cross(a), n);
    const turned = () => {
      const group = new Group();
      group.quaternion.setFromRotationMatrix(turn);
      return group;
    };

    const up = new Vector3(...screenUp).applyMatrix4(turn.clone().invert());
    const face = new Group();
    face.position.z = 12.8;
    face.rotation.z = Math.atan2(-up.x, up.y);
    const screenFace = turned().add(face);

    // Falls off more slowly than a real lamp: at the square of the distance, what stands next to it burns while the far side stays black.
    const light = new PointLight(new Color(0.025, 0.085, 1), 3.4, 9, 1);
    // The single rear fan sits against the holed panel, where a lamp this near shows through from behind.
    light.position.copy(n).multiplyScalar(shared ? 105 : 165);
    const spin = turned();
    const spinner = new Group();
    spin.add(spinner);

    const own = (group) => {
      const copy = group.clone();
      copy.quaternion.setFromRotationMatrix(turn);
      return copy;
    };
    if (shared) {
      const body = turned();
      instances.put(from.body, body);
      instances.put(from.disc, face);
      instances.put(from.rotor, spinner);
      return { parts: [body, screenFace, spin], light, spinner };
    }
    spinner.add(from.rotor.clone());
    face.add(from.disc.clone());
    const screen = own(from.screen);
    screen.add(...screenFace.children.map((c) => c.clone()));
    return { frame: own(from.frame), ring: own(from.ring), rotor: spin, screen, light, spinner };
  };
}
