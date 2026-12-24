import { mix } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';

const groove = (at, r) => [[at - 0.006, r], [at - 0.0055, r - 0.008], [at + 0.0055, r - 0.008], [at + 0.006, r]];

export function writeWheel(solid, [x, y, z], r, side, fine, style = 0) {
  const parts = fine ? 36 : 12;
  const around = (profile, look, step = 1) => {
    solid.set(look);
    solid.sheet((s, t) => {
      const k = t * (profile.length - 1);
      const i = Math.min(profile.length - 2, Math.floor(k));
      const [out, rr] = [mix(profile[i][0], profile[i + 1][0], k - i), mix(profile[i][1], profile[i + 1][1], k - i)];
      const angle = s * Math.PI * 2 * side;
      return [x + side * out, y + Math.sin(angle) * rr, z + Math.cos(angle) * rr];
    }, parts, (profile.length - 1) * step, { both: true });
  };
  const tread = fine ? [-0.045, 0, 0.045].flatMap((at) => groove(at, r)) : [[-0.05, r], [0.05, r]];
  around([[-0.085, r * 0.64], [-0.099, r * 0.82], [-0.094, r * 0.94], [-0.082, r * 0.985], ...tread, [0.08, r * 0.988], [0.088, r * 0.97], [0.0885, r * 0.955], [0.0935, r * 0.945], [0.101, r * 0.84], [0.1, r * 0.76], [0.092, r * 0.71], [0.08, r * 0.675]], { color: [0.017, 0.017, 0.018], kind: KIND.rubber, shade: 0.85 });
  const metal = [[0.33, 0.34, 0.35], [0.2, 0.205, 0.21]][style];
  around([[0.078, r * 0.665], [0.088, r * 0.68], [0.086, r * 0.655], [0.07, r * 0.63], [0.02, r * 0.6], [-0.03, r * 0.6]], { color: metal, kind: KIND.chrome, shade: 0.75 }, fine ? 2 : 1);
  around([[-0.03, r * 0.62], [-0.03, 0.02]], { color: [0.012, 0.012, 0.013], kind: KIND.rubber, shade: 0.2 });
  const at = (rr, angle, out) => [x + side * out, y + Math.sin(angle) * rr, z + Math.cos(angle) * rr];
  if (!fine) {
    solid.set({ color: metal, kind: KIND.chrome, shade: 0.7 });
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; solid.quad([at(0.02, a - 1.4, 0.05), at(0.02, a + 1.4, 0.05), at(r * 0.63, a + 0.13, 0.055), at(r * 0.63, a - 0.13, 0.055)], [side, 0, 0]); }
    return;
  }
  around([[-0.012, r * 0.42], [-0.004, r * 0.42], [-0.002, r * 0.24]], { color: [0.24, 0.22, 0.2], kind: KIND.chrome, shade: 0.5 });
  const count = [5, 7][style];
  const [half0, half1, deep] = [[0.3, 0.17, 0.036], [0.19, 0.075, 0.03]][style];
  for (let k = 0; k < count; k++) {
    const middle = (k / count) * Math.PI * 2 + 0.3;
    const steps = 4;
    const line = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const [rr, h] = [r * mix(0.17, 0.655, t), mix(half0 * 0.75, half1, t ** 0.6)];
      return { rr, h, out: 0.05 + 0.026 * t ** 2 - 0.012 * Math.sin(t * Math.PI) };
    });
    for (let i = 0; i < steps; i++) {
      const [p, q] = [line[i], line[i + 1]];
      solid.set({ color: metal, kind: KIND.chrome, shade: 1 });
      const lift = (q.out - p.out) / (q.rr - p.rr);
      const face = [side, -Math.sin(middle) * lift, -Math.cos(middle) * lift];
      const size = Math.hypot(...face);
      solid.quad([at(p.rr, middle - p.h, p.out), at(p.rr, middle + p.h, p.out), at(q.rr, middle + q.h, q.out), at(q.rr, middle - q.h, q.out)], face.map((v) => v / size));
      for (const s of [-1, 1]) {
        solid.set({ shade: 0.55 });
        const [pa, qa] = [middle + s * p.h, middle + s * q.h];
        solid.quad([at(p.rr, pa, p.out), at(q.rr, qa, q.out), at(q.rr, qa, q.out - deep), at(p.rr, pa, p.out - deep)], [0, Math.cos(middle) * s, -Math.sin(middle) * s], [0.8, 0.8, 0.2, 0.2]);
      }
    }
    const nut = at(r * 0.11, middle + 0.5, 0.058);
    solid.set({ color: [0.09, 0.09, 0.095], kind: KIND.chrome, shade: 0.8 });
    solid.tube([nut, [nut[0] + side * 0.008, nut[1], nut[2]]], 0.008, 6, { capped: true });
  }
  around([[0.03, r * 0.2], [0.05, r * 0.19], [0.056, r * 0.16], [0.056, r * 0.075], [0.066, r * 0.07], [0.068, 0.003]], { color: metal, kind: KIND.chrome, shade: 0.95 });
}

// Without a liner daylight shows between tyre and body.
export function writeArch(solid, [x, z], { wheel, lift = 0 }, side) {
  const r = wheel + 0.063;
  solid.set({ color: [0.012, 0.012, 0.013], kind: KIND.rubber, shade: 0.22 });
  const inner = x - 0.36;
  solid.sheet((s, t) => {
    const a = mix(-0.32, Math.PI + 0.32, s);
    return [side * mix(x, inner, t), wheel + Math.sin(a) * r, z + Math.cos(a) * r];
  }, 18, 1, { both: true });
  solid.sheet((s, t) => {
    const a = mix(-0.32, Math.PI + 0.32, s);
    return [side * inner, wheel + lift + Math.sin(a) * r * t, z + Math.cos(a) * r * t];
  }, 18, 1, { both: true });
}
