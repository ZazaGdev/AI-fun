export const STEP = 1 / 60;
export const HIT_AT = 21;
export const EVENT_END = 260;

export const PHASES = [[0, 'Evening'], [6, 'A second light'], [HIT_AT, 'The strike'], [45, 'Dust and fire'], [150, 'The evening after']];

export const phaseAt = (time) => PHASES.findLast(([from]) => time >= from)?.[1] ?? PHASES[0][1];
