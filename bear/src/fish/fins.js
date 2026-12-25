import { mix } from '../place/noise.js';
import { finished, section, surface } from './shape.js';

const onTop = (x) => [0.5 - x, section(x).top - 0.008, 0];
const below = (x) => [0.5 - x, section(x).low + 0.008, 0];
const onSide = (x, phi, side) => {
  const [s, y, z] = surface(x, phi, side);
  return [s, y, z * 0.94];
};

function fins() {
  const list = [
    {
      id: 0, rays: 19,
      root: (u) => [0.5 - 0.845, mix(0.04, -0.036, u), 0],
      tip: (u) => {
        const from = Math.abs(u - 0.5) * 2;
        return [-0.5 + 0.052 * (1 - from ** 1.5) - 0.004 * from ** 8, mix(0.128, -0.122, u) * (1 - 0.04 * from ** 6), 0];
      },
    },
    {
      id: 1, rays: 12,
      root: (u) => onTop(mix(0.425, 0.57, u)),
      tip: (u) => {
        const [s, y] = onTop(mix(0.425, 0.57, u));
        const tall = mix(0.092, 0.03, u ** 0.8);
        return [s - 0.05 - 0.02 * u, y + tall, 0];
      },
    },
    {
      id: 2, rays: 4,
      root: (u) => onTop(mix(0.715, 0.758, u)),
      tip: (u) => {
        const [s, y] = onTop(mix(0.715, 0.758, u));
        return [s - 0.032, y + 0.028 * Math.sin(mix(0.35, 0.95, u) * Math.PI), 0];
      },
    },
    {
      id: 3, rays: 11,
      root: (u) => below(mix(0.66, 0.775, u)),
      tip: (u) => {
        const [s, y] = below(mix(0.66, 0.775, u));
        return [s - 0.04 - 0.015 * u, y - mix(0.078, 0.028, u ** 0.7), 0];
      },
    },
  ];
  for (const side of [-1, 1]) {
    list.push({
      id: 4, rays: 10, side,
      root: (u) => onSide(mix(0.232, 0.262, u), mix(2.2, 2.45, u), side),
      tip: (u) => {
        const [s, y, z] = onSide(mix(0.232, 0.262, u), mix(2.2, 2.45, u), side);
        const long = mix(0.13, 0.055, u);
        return [s - long * 0.82, y - long * mix(0.22, 0.55, u), z + side * long * mix(0.6, 0.3, u)];
      },
    });
    list.push({
      id: 5, rays: 8, side,
      root: (u) => onSide(mix(0.52, 0.548, u), 2.78, side),
      tip: (u) => {
        const [s, y, z] = onSide(mix(0.52, 0.548, u), 2.78, side);
        const long = mix(0.085, 0.045, u);
        return [s - long * 0.82, y - long * 0.55, z + side * long * 0.35];
      },
    });
  }
  return list;
}

export function buildFins({ along = 6, across = 1 } = {}) {
  const out = { position: [], skin: [], move: [], index: [] };
  for (const fin of fins()) {
    const columns = fin.rays * across;
    const first = out.position.length / 3;
    for (let i = 0; i <= columns; i++) {
      const u = i / columns;
      const [a, b] = [fin.root(u), fin.tip(u)];
      for (let j = 0; j <= along; j++) {
        const t = j / along;
        const bend = Math.sin(t * Math.PI) * 0.006;
        out.position.push(mix(a[0], b[0], t) - (fin.id ? bend : 0), mix(a[1], b[1], t), mix(a[2], b[2], t));
        out.skin.push(u, t, fin.id, fin.rays);
        out.move.push(fin.id === 0 ? t * 0.7 : t, fin.side ?? 0, 0, 0);
      }
    }
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < along; j++) {
        const a = first + i * (along + 1) + j;
        const b = a + along + 1;
        out.index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  return finished(out);
}

export const FIN_LODS = { near: { along: 7, across: 2 }, far: { along: 2, across: 1 } };
