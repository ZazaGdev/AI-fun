import { PLAYER } from '../../sim/feel.js';

// The longest way across the room to the south wall, for the widest sightline over it.
const FAR = 24;
const WALL = 5.2;

// Only behind the south windows, and no higher than the wall hides from anywhere one can stand: above the walls is sky alone.
export function southOnly(level) {
  const south = level.floor.maxZ;
  return (x, z, wide, deep, top) => {
    const gap = z - deep / 2 - south;
    if (gap < 1) return null;
    return Math.min(top, PLAYER.eye + (WALL - PLAYER.eye) * (1 + gap / FAR) - 0.2);
  };
}
