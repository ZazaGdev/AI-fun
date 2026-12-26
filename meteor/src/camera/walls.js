const ROOM = 0.45;
// Shorter than the thinnest house is deep, because a longer step could come out on the far side of a wall.
const STRIDE = 0.4;

export const boxOf = (b) => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, y0: -5, y1: b.ground + b.height + (b.flat || b.family === 'block' ? 0 : 1.8), struck: b.detailed && b.fate?.ring === 'heap' });

export function createWalls(boxes) {
  let struck = false;
  const out = (at) => {
    for (const box of boxes) {
      if (struck && box.struck) continue;
      const deep = [at[0] - (box.x0 - ROOM), box.x1 + ROOM - at[0], at[2] - (box.z0 - ROOM), box.z1 + ROOM - at[2], box.y1 + ROOM - at[1]];
      if (deep.some((d) => d <= 1e-6) || at[1] < box.y0) continue;
      const side = deep.indexOf(Math.min(...deep));
      if (side === 0) at[0] = box.x0 - ROOM;
      else if (side === 1) at[0] = box.x1 + ROOM;
      else if (side === 2) at[2] = box.z0 - ROOM;
      else if (side === 3) at[2] = box.z1 + ROOM;
      else at[1] = box.y1 + ROOM;
    }
    return at;
  };
  return {
    out,
    strike(now) { struck = now; },
    slide(from, to) {
      const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
      const strides = Math.min(60, Math.max(1, Math.ceil(Math.hypot(...way) / STRIDE)));
      const at = [...from];
      for (let i = 0; i < strides; i++) {
        for (let k = 0; k < 3; k++) at[k] += way[k] / strides;
        out(at);
      }
      return at;
    },
  };
}
