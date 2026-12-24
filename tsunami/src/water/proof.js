import { WebGPURenderer } from 'three/webgpu';
import { STEP } from '../event/script.js';
import { randomFrom } from '../ground/noise.js';
import { createSolver } from './solver.js';

const G = 9.81;
const renderer = new WebGPURenderer();
await renderer.init();

const readState = async (solver) => new Float32Array(await renderer.getArrayBufferAsync(solver.attributes.state));

async function run(solver, seconds) {
  for (let s = 0; s < Math.round(seconds / STEP); s++) {
    solver.step(s * STEP);
    if (s % 60 === 59) await renderer.backend.device.queue.onSubmittedWorkDone();
  }
  return readState(solver);
}

async function stillLake() {
  const [nx, nz, dx, level] = [240, 160, 0.5, 2];
  const random = randomFrom(5);
  const start = new Float32Array(nx * nz * 4);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let z = 0.8 * Math.sin(i * 0.11) * Math.cos(j * 0.07) + 0.5 * random();
      if (Math.hypot(i - 120, j - 80) < 22) z = 3.2 - 0.05 * Math.hypot(i - 120, j - 80);
      if (i > 180 && i < 200 && j > 40 && j < 90) z = 14;
      start.set([Math.max(0, level - z), 0, 0, z], (j * nx + i) * 4);
    }
  }
  const state = await run(createSolver(renderer, { nx, nz, dx, start }), 20);
  let fastest = 0;
  let off = 0;
  for (let k = 0; k < state.length; k += 4) {
    if (state[k] < 0.02) continue;
    fastest = Math.max(fastest, Math.hypot(state[k + 1], state[k + 2]) / state[k]);
    off = Math.max(off, Math.abs(state[k] + state[k + 3] - level));
  }
  return { fastest, off };
}

function damExact(x, t, deep, low) {
  const cl = Math.sqrt(G * deep);
  let [a, b] = [low, deep];
  for (let k = 0; k < 80; k++) {
    const h = (a + b) / 2;
    const behind = 2 * (cl - Math.sqrt(G * h));
    const ahead = (h - low) * Math.sqrt((G / 2) * (1 / h + 1 / low));
    if (behind > ahead) a = h; else b = h;
  }
  const middle = (a + b) / 2;
  const u = 2 * (cl - Math.sqrt(G * middle));
  const shock = (middle * u) / (middle - low);
  const s = x / t;
  let h = low;
  if (s < -cl) h = deep;
  else if (s < u - Math.sqrt(G * middle)) h = (2 * cl - s) ** 2 / (9 * G);
  else if (s < shock) h = middle;
  return { h, front: shock * t };
}

async function damBreak(across) {
  const [long, wide, dx, deep, low, seconds] = [400, 16, 0.5, 6, 1, 6];
  const [nx, nz] = across ? [wide, long] : [long, wide];
  const start = new Float32Array(nx * nz * 4);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) start[(j * nx + i) * 4] = (across ? j : i) < long / 2 ? deep : low;
  const state = await run(createSolver(renderer, { nx, nz, dx, start }), seconds);
  let error = 0;
  let volume = 0;
  let front = 0;
  for (let k = 0; k < long; k++) {
    const x = (k + 0.5 - long / 2) * dx;
    const h = state[(across ? k * nx + 8 : 8 * nx + k) * 4];
    const exact = damExact(x, seconds, deep, low);
    error += Math.abs(h - exact.h);
    volume += exact.h;
    if (h > 2) front = x;
  }
  const exactFront = damExact(0, seconds, deep, low).front;
  return { level: error / volume, front: Math.abs(front - exactFront) / exactFront, at: front, exactFront };
}

/** A dam onto dry ground: the tongue must not go under zero or blow up. */
async function dryDam() {
  const [nx, nz, dx] = [400, 60, 0.5];
  const start = new Float32Array(nx * nz * 4);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const wall = i > 240 && i < 260 && j > 20 && j < 40 ? 20 : 0;
      start.set([i < 160 ? 8 : 0, 0, 0, wall], (j * nx + i) * 4);
    }
  }
  const state = await run(createSolver(renderer, { nx, nz, dx, start }), 12);
  let lowest = Infinity;
  let sum = 0;
  for (let k = 0; k < state.length; k += 4) {
    lowest = Math.min(lowest, Number.isFinite(state[k] + state[k + 1] + state[k + 2]) ? state[k] : -Infinity);
    sum += state[k];
  }
  return { lowest, kept: sum / (160 * nz * 8) };
}

window.__proof = { lake: await stillLake(), damX: await damBreak(false), damZ: await damBreak(true), dry: await dryDam() };
