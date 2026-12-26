// Everything about the train's shape is read from the level's own boxes, so that the picture cannot drift from the fight.
export const SILL = 0.95;
export const HEAD = 2.05;
const MARGIN = 0.3;
const POST = 0.14;
const WIDEST = 1.45;

function windowsBetween(a, b) {
  const room = b - a - MARGIN * 2;
  if (room < 0.4) return [];
  const count = Math.ceil((room + POST) / (WIDEST + POST));
  const wide = (room - POST * (count - 1)) / count;
  return Array.from({ length: count }, (_, i) => [a + MARGIN + i * (wide + POST), a + MARGIN + i * (wide + POST) + wide]);
}

export function trainLayout(level) {
  const rest = level.moving(level.train.glide);
  const roofs = rest.filter((box) => box.kind === 'train' && box.min[1] > 2.5);
  const front = roofs[0].max[2];
  const far = roofs[0].min[2];
  const high = roofs[0].max[1];
  const leaves = rest.filter((box) => box.kind === 'door');
  const doorHigh = leaves[0].max[1];
  const half = leaves[0].max[0] - leaves[0].min[0];
  const doors = [];
  for (let i = 0; i < leaves.length; i += 2) doors.push(leaves[i].max[0]);

  const cars = roofs.map((roof) => {
    const [from, to] = [roof.min[0], roof.max[0]];
    const own = doors.filter((x) => x > from && x < to);
    const walls = [];
    let start = from;
    for (const x of own) {
      walls.push([start, x - half]);
      start = x + half;
    }
    walls.push([start, to]);
    return { from, to, doors: own, walls, windows: walls.flatMap(([a, b]) => windowsBetween(a, b)) };
  });

  return { cars, doors, front, far, high, doorHigh, half };
}

export function trainAt(level, since, opened) {
  const closed = level.moving(level.train.glide);
  const now = level.moving(Math.max(0, since), opened);
  const door = closed.findIndex((box) => box.kind === 'door');
  const along = now[0].min[0] - closed[0].min[0];
  return { along, open: level.train.doors.map((_, i) => Math.abs(now[door + i * 2].min[0] - closed[door + i * 2].min[0] - along)) };
}

// A dent goes along with its leaf, or it would hang in the open doorway.
export function carriedBy(layout, open, x) {
  const i = layout.doors.findIndex((door) => Math.abs(x - door) <= layout.half);
  return i < 0 ? 0 : Math.sign(x - layout.doors[i]) * open[i];
}

export function onWindow(layout, x, y) {
  return y > SILL && y < HEAD && layout.cars.some((car) => car.windows.some(([a, b]) => x > a && x < b));
}
