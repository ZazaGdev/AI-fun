import { positionWorld, smoothstep, uniform } from 'three/tsl';
import { END_U } from './path.js';
import { WATER } from './river-shape.js';

export const wetLine = uniform(WATER + 0.035);

// Only by the river, because the floor of the cave is lower than some of the water.
export const riverZone = (position) => smoothstep(END_U - 2.6, END_U - 1.6, position.z.negate());

export const wetAt = (position = positionWorld) => smoothstep(wetLine.add(0.11), wetLine.sub(0.015), position.y).mul(riverZone(position));
