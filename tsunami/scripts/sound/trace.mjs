import { readFileSync, writeFileSync } from 'node:fs';
import { GRID } from '../../src/ground/height.js';
import { SPACING, createField } from '../../src/sound/field.js';

// The water at the points of the field and not the field itself, so that a change in field.js needs no new trace. In mm and mm/s.
export const POINTS = { x0: GRID.x0, z0: GRID.z0, spacing: SPACING, wide: (GRID.nx * GRID.dx) / SPACING, high: (GRID.nz * GRID.dx) / SPACING };
const TICK_VALUES = POINTS.wide * POINTS.high * 3;

export function writeTrace(file, head, waters) {
  const first = Buffer.from(JSON.stringify(head));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(first.length);
  writeFileSync(file, Buffer.concat([size, first, ...waters]));
}

export function readTrace(file) {
  const all = readFileSync(file);
  const length = all.readUInt32LE(0);
  const head = JSON.parse(all.subarray(4, 4 + length));
  if (all.length - 4 - length !== head.times.length * TICK_VALUES * 2) throw new Error(`${file} was made with another grid: make it again with record.mjs --trace.`);
  let tick = 0;
  const waterAt = (x, z) => {
    const point = Math.floor((z - GRID.z0) / SPACING) * POINTS.wide + Math.floor((x - GRID.x0) / SPACING);
    const at = 4 + length + (tick * TICK_VALUES + point * 3) * 2;
    const depth = all.readInt16LE(at) / 1000;
    return depth > 0 ? { depth, u: all.readInt16LE(at + 2) / 1000, w: all.readInt16LE(at + 4) / 1000 } : null;
  };
  const field = createField(waterAt);
  const [power, run] = [[], []];
  const events = head.events.map((list, k) => {
    tick = k;
    field.read();
    power.push(field.power.slice());
    run.push(field.run.slice());
    return [...list, ...field.slams];
  });
  return { ...head, events, power, run, waterAt: (k, x, z) => { tick = k; return waterAt(x, z); } };
}
