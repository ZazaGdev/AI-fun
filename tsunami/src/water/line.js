import { GRAVITY as G } from '../event/script.js';

// The solver of the graphics card along one line of ground, so that the script and the scheme can be tested without a browser.
const DRY = 0.002;
const minmod = (a, b) => (a * b <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(a), Math.abs(b)));
const speed = (h, hu) => (h < DRY ? 0 : hu / h);

export function faceFlux(hl, ul, hr, ur) {
  const cl = Math.sqrt(G * hl);
  const cr = Math.sqrt(G * hr);
  if (hl < 1e-6 && hr < 1e-6) return [0, 0];
  const mid = 0.5 * (cl + cr) + 0.25 * (ul - ur);
  const us = 0.5 * (ul + ur) + cl - cr;
  const cs = Math.max(0, mid);
  const sl = hl < 1e-6 ? ur - 2 * cr : Math.min(ul - cl, us - cs);
  const sr = hr < 1e-6 ? ul + 2 * cl : Math.max(ur + cr, us + cs);
  const fl = [hl * ul, hl * ul * ul + 0.5 * G * hl * hl];
  const fr = [hr * ur, hr * ur * ur + 0.5 * G * hr * hr];
  if (sl >= 0) return fl;
  if (sr <= 0) return fr;
  const w = 1 / (sr - sl);
  return [(sr * fl[0] - sl * fr[0] + sl * sr * (hr - hl)) * w, (sr * fl[1] - sl * fr[1] + sl * sr * (hr * ur - hl * ul)) * w];
}

export function createLine({ ground, dx, level = 0, rough = () => 0.025, sea = null }) {
  const n = ground.length;
  const z = Float64Array.from(ground);
  let h = z.map((g, i) => Math.max(0, (typeof level === 'function' ? level(i) : level) - g));
  let q = new Float64Array(n);
  let time = 0;
  const still = Math.max(0, -z[0]);

  function change(h0, q0, at) {
    const ghost = (i) => {
      if (i < 0) {
        if (!sea) return [h0[-i - 1], -q0[-i - 1], z[-i - 1]];
        const inward = 2 * (Math.sqrt(G * (still + sea(at))) - Math.sqrt(G * still)) + 2 * Math.sqrt(G * (still + sea(at)));
        const outward = speed(h0[0], q0[0]) - 2 * Math.sqrt(G * h0[0]);
        const c = (inward - outward) / 4;
        return [(c * c) / G, (c * c) / G * (inward + outward) / 2, z[0]];
      }
      if (i >= n) return [h0[2 * n - 1 - i], -q0[2 * n - 1 - i], z[2 * n - 1 - i]];
      return [h0[i], q0[i], z[i]];
    };
    const edge = (a, b, c, side) => {
      const wet = a[0] > DRY && b[0] > DRY && c[0] > DRY;
      const dh = wet ? 0.5 * minmod(b[0] - a[0], c[0] - b[0]) : 0;
      const de = wet ? 0.5 * minmod(b[0] + b[2] - a[0] - a[2], c[0] + c[2] - b[0] - b[2]) : 0;
      const du = wet ? 0.5 * minmod(speed(b[0], b[1]) - speed(a[0], a[1]), speed(c[0], c[1]) - speed(b[0], b[1])) : 0;
      const hf = b[0] + side * dh;
      return { h: hf, z: b[0] + b[2] + side * de - hf, u: speed(b[0], b[1]) + side * du, z0: b[2], h0: b[0] };
    };
    const dh = new Float64Array(n);
    const dq = new Float64Array(n);
    for (let i = 0; i <= n; i++) {
      const [a, b, c, d] = [ghost(i - 2), ghost(i - 1), ghost(i), ghost(i + 1)];
      const l = edge(a, b, c, 1);
      const r = edge(b, c, d, -1);
      const top = Math.max(l.z, r.z);
      const hl = Math.max(0, l.h + l.z - top);
      const hr = Math.max(0, r.h + r.z - top);
      const [fh, fq] = faceFlux(hl, l.u, hr, r.u);
      const left = fq + 0.5 * G * (l.h * l.h - hl * hl) + G * l.h0 * (l.z - l.z0);
      const right = fq + 0.5 * G * (r.h * r.h - hr * hr) + G * r.h0 * (r.z - r.z0);
      if (i > 0) { dh[i - 1] -= fh / dx; dq[i - 1] -= left / dx; }
      if (i < n) { dh[i] += fh / dx; dq[i] += right / dx; }
    }
    return [dh, dq];
  }

  const drag = (hi, qi, i, dt) => (hi < DRY ? 0 : qi / (1 + (dt * G * rough(i) ** 2 * Math.abs(qi / hi)) / Math.max(hi, 0.02) ** (4 / 3)));

  return {
    get h() { return h; },
    get q() { return q; },
    get time() { return time; },
    z,
    step(dt) {
      const [dh1, dq1] = change(h, q, time);
      const h1 = h.map((v, i) => Math.max(0, v + dt * dh1[i]));
      const q1 = q.map((v, i) => drag(h1[i], v + dt * dq1[i], i, dt));
      const [dh2, dq2] = change(h1, q1, time + dt);
      h = h.map((v, i) => Math.max(0, 0.5 * (v + h1[i] + dt * dh2[i])));
      q = q.map((v, i) => drag(h[i], 0.5 * (v + q1[i] + dt * dq2[i]), i, dt));
      time += dt;
    },
  };
}
