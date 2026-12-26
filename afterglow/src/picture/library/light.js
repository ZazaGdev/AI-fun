import { Color, Vector3 } from 'three';

const ELEVATION = (62 * Math.PI) / 180;
// From the south east: east is +x and south is +z.
const SUN = new Vector3(Math.cos(ELEVATION) * Math.SQRT1_2, Math.sin(ELEVATION), Math.cos(ELEVATION) * Math.SQRT1_2);

export const NOON = {
  sun: SUN,
  colour: new Color('#fdf8ee'),
  // Far less than in the morning, because at this height nearly all of it falls on the floor.
  power: 2.75,
  sky: '#c4d6f4',
  bounce: '#e4e0d8',
  skyPower: 1.75,
  thrown: '#d6e0f2',
  thrownPower: 0.75,
  thrownFrom: new Vector3(-SUN.x, -SUN.y * 1.4, -SUN.z).normalize(),
  warm: '#f1ede2',
  held: { min: [-9.4, -0.1, -9], max: [9.4, 5.4, 7] },
  centre: [0, 2, -1],
};
