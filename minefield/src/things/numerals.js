// Our own and no font, because a font is somebody else's shape and differs from computer to computer.
// All lengths are in units of the height of a sign, x to the right and y up from its middle.

export const BOX = [0.66, 1];
export const SIGNS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '-'];
export const MINUS = 10;
export const STROKE = 0.185;
const HALF = STROKE / 2;

const line = (ax, ay, bx, by) => ({ ax, ay, bx, by });
const arc = (x, y, radius, a, b) => ({ x, y, radius, a: (a * Math.PI) / 180, sweep: ((b - a) * Math.PI) / 180 });

const bowl = (x, y, radius) => arc(x, y, radius, 0, 360);

const six = [bowl(0, -0.195, 0.22), arc(0.4695, -0.2, 0.6895, 117.5, 180)];
const turned = (strokes) => strokes.map((s) => (s.radius === undefined ? line(-s.ax, -s.ay, -s.bx, -s.by) : { ...s, x: -s.x, y: -s.y, a: s.a + Math.PI }));

const STROKES = [
  [arc(0, 0.185, 0.23, 0, 180), arc(0, -0.185, 0.23, 180, 360), line(0.23, -0.195, 0.23, 0.195), line(-0.23, -0.195, -0.23, 0.195)],
  [line(0.07, -0.5, 0.07, 0.5), line(0.1, 0.47, -0.19, 0.22)],
  [arc(0, 0.21, 0.205, -36, 168), line(0.19, 0.123, -0.19, -0.41), line(-0.28, -0.415, 0.28, -0.415)],
  [arc(0, 0.2225, 0.1925, -90, 148), arc(0, -0.1925, 0.2225, -148, 90), line(-0.075, 0.03, 0.01, 0.03)],
  [line(0.12, -0.5, 0.12, 0.5), line(0.11, 0.49, -0.232, -0.14), line(-0.31, -0.17, 0.31, -0.17)],
  [line(-0.245, 0.415, 0.245, 0.415), line(-0.16, 0.45, -0.165, 0.01), arc(-0.005, -0.18, 0.235, -148, 132)],
  six,
  [line(-0.29, 0.415, 0.29, 0.415), line(0.2, 0.42, -0.08, -0.52)],
  [bowl(0, 0.238, 0.172), bowl(0, -0.208, 0.205)],
  turned(six),
  [line(-0.22, 0, 0.22, 0)],
];

function toLine({ ax, ay, bx, by }, x, y) {
  const length = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / length;
  const uy = (by - ay) / length;
  const along = Math.abs((x - ax) * ux + (y - ay) * uy - length / 2) - length / 2;
  const across = Math.abs((y - ay) * ux - (x - ax) * uy) - HALF;
  if (along > 0 && across > 0) return Math.hypot(along, across);
  return Math.max(along, across);
}

function toArc({ x: cx, y: cy, radius, a, sweep }, x, y) {
  const dx = x - cx;
  const dy = y - cy;
  const turn = 2 * Math.PI;
  const past = (((Math.atan2(dy, dx) - a) % turn) + turn) % turn;
  const across = Math.abs(Math.hypot(dx, dy) - radius) - HALF;
  if (sweep >= turn - 1e-6) return across;
  let cut = Infinity;
  for (const angle of [a, a + sweep]) {
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const reach = Math.min(radius + HALF, Math.max(radius - HALF, dx * ux + dy * uy));
    cut = Math.min(cut, Math.hypot(dx - ux * reach, dy - uy * reach));
  }
  // Because a distance that jumps at a flat end comes out of the texture as saw teeth, inside counts the end too.
  if (past > sweep) return cut;
  return across < 0 ? -Math.min(-across, cut) : across;
}

export function distanceTo(sign, x, y) {
  let near = Infinity;
  for (const stroke of STROKES[sign]) near = Math.min(near, stroke.radius === undefined ? toLine(stroke, x, y) : toArc(stroke, x, y));
  // Cut to the box, because a slanted stroke's flat end would otherwise stick out above or below the others.
  return Math.max(near, Math.abs(y) - BOX[1] / 2, Math.abs(x) - BOX[0] / 2);
}

export const TEXELS = 128;
export const SPAN = 1.28;
export const REACH = 0.2;

export function bakeSigns() {
  const data = new Uint8Array(TEXELS * TEXELS * SIGNS.length);
  for (let sign = 0; sign < SIGNS.length; sign++) {
    for (let j = 0; j < TEXELS; j++) {
      const y = ((j + 0.5) / TEXELS - 0.5) * SPAN;
      for (let i = 0; i < TEXELS; i++) {
        const x = ((i + 0.5) / TEXELS - 0.5) * SPAN;
        const d = distanceTo(sign, x, y);
        data[(sign * TEXELS + j) * TEXELS + i] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + d / (2 * REACH))));
      }
    }
  }
  return data;
}
