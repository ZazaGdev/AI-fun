export const TITLE = 'AFTERGLOW';
export const LINE = 'The morning waits while you stand still.';
export const CREDIT = 'Inspired by SUPERHOT (2016). Not affiliated with its makers.';

export const KEYS = [
  ['W A S D', 'move'],
  ['mouse', 'look'],
  ['left button', 'shoot'],
  ['right button', 'throw'],
  ['R', 'again'],
  ['M', 'sound'],
  ['Esc', 'pause'],
];

export const BEGIN = 'Click to begin';
export const PAUSED = 'Paused';
export const GO_ON = 'Click to go on';
export const AGAIN_AFTER_HIT = 'R or click';
export const NEW_FIGHT = 'Click or R for a new fight';
export const SKIP = 'Click or R to skip';
export const THROW_IT = 'throw it';
export const SOUND_ON = 'sound on';
export const SOUND_OFF = 'sound off';
export const NEEDS_MOUSE = 'Afterglow needs a mouse and a keyboard.';
export const NO_GRAPHICS = 'This browser cannot draw the station. Turn on hardware acceleration or try a current Chrome, Edge or Firefox.';

export const score = (real, light) => `${real.toFixed(1)} seconds for you. ${light.toFixed(1)} seconds of morning.`;
