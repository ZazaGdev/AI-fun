import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import { brightness, colourAt, EMBER, EMBER_HOT } from './colours.js';
import { hash } from './hash.js';
import { along, reachOf } from './trails.js';

const MOST = 4000;
const COOL = 2.5;
const EMBERS = 420;
const EMBER_LIFE = 4.5;

const VIOLET = [0.35, 0.1, 0.9];

const mix = (a, b, k) => a.map((value, i) => value + (b[i] - value) * k);
const clamp = (x) => Math.min(1, Math.max(0, x));

function emberColour(k) {
  if (k < 0.12) return mix(EMBER_HOT, EMBER, k / 0.12);
  return mix(EMBER, VIOLET, clamp((k - 0.45) / 0.4));
}

// A point on the body that just fell, so that the embers begin in its shape.
function onBody(n, i) {
  const part = hash(n, i * 7);
  const u = hash(n, i * 7 + 1);
  const angle = hash(n, i * 7 + 2) * Math.PI * 2;
  if (part < 0.12) {
    const up = u * 2 - 1;
    const r = 0.11 * Math.sqrt(1 - up * up);
    return [Math.cos(angle) * r, 1.62 + up * 0.12, Math.sin(angle) * r];
  }
  if (part < 0.58) return [Math.cos(angle) * 0.17, 0.92 + u * 0.55, Math.sin(angle) * 0.1];
  const side = hash(n, i * 7 + 3) < 0.5 ? -1 : 1;
  if (part < 0.74) return [side * 0.25 + Math.cos(angle) * 0.04, 0.85 + u * 0.55, Math.sin(angle) * 0.04];
  return [side * 0.1 + Math.cos(angle) * 0.06, u * 0.9, Math.sin(angle) * 0.06];
}

export function createSparks() {
  const position = new BufferAttribute(new Float32Array(MOST * 3), 3).setUsage(DynamicDrawUsage);
  const colour = new BufferAttribute(new Float32Array(MOST * 3), 3).setUsage(DynamicDrawUsage);
  const size = new BufferAttribute(new Float32Array(MOST), 1).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('colour', colour);
  geometry.setAttribute('size', size);

  const material = new ShaderMaterial({
    uniforms: { uScale: { value: 1000 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `
      attribute vec3 colour;
      attribute float size;
      uniform float uScale;
      varying vec3 vColour;
      void main() {
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * seen;
        float pixels = size * uScale / max(0.1, -seen.z);
        gl_PointSize = clamp(pixels, 1.5, 400.0);
        vColour = colour * min(1.0, pixels / 1.5);
      }
    `,
    fragmentShader: `
      varying vec3 vColour;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float glow = exp(-r * r * 5.0) - exp(-5.0);
        gl_FragColor = vec4(vColour * max(glow, 0.0), 1.0);
      }
    `,
  });

  const points = new Points(geometry, material);
  points.frustumCulled = false;
  let count = 0;

  function put(at, tint, amount, wide) {
    if (count >= MOST) return;
    position.setXYZ(count, at[0], at[1], at[2]);
    colour.setXYZ(count, tint[0] * amount, tint[1] * amount, tint[2] * amount);
    size.setX(count, wide);
    count++;
  }

  function wallHit(hit, time, lights) {
    const age = time - hit.time;
    if (age < 0 || age > COOL) return;
    const heat = (1 - age / COOL) ** 2;
    const tint = colourAt(hit.by, age * 0.9);
    const off = [hit.at[0] - hit.dir[0] * 0.04, hit.at[1] - hit.dir[1] * 0.04, hit.at[2] - hit.dir[2] * 0.04];
    put(off, tint, 5 * heat, 0.11);
    put(off, tint, 0.8 * heat, 0.5);
    lights.push({ at: [off[0] - hit.dir[0] * 0.1, off[1] - hit.dir[1] * 0.1, off[2] - hit.dir[2] * 0.1], colour: tint.map((c) => c * heat * 0.22), size: 0.18 });
    for (let i = 0; i < 26; i++) {
      const life = 0.25 + hash(hit.n, i * 5) * 0.8;
      if (age > life) continue;
      const speed = 0.8 + hash(hit.n, i * 5 + 1) * 3;
      const way = [0, 1, 2].map((axis) => -hit.dir[axis] * 0.9 + (hash(hit.n, i * 5 + 2 + axis) - 0.5) * 1.8);
      // Drag, so that sparks leave fast and then hang.
      const reach = (speed * (1 - Math.exp(-4 * age))) / 4;
      const at = [off[0] + way[0] * reach, Math.max(0.01, off[1] + way[1] * reach - 1.6 * age * age), off[2] + way[2] * reach];
      put(at, mix([1, 1, 1], tint, clamp(age * 8)), 4 * (1 - age / life), 0.022);
    }
  }

  function fall(one, time, lights) {
    const age = time - one.time;
    if (age < 0 || age > EMBER_LIFE) return;
    const [sin, cos] = [Math.sin(one.facing), Math.cos(one.facing)];
    for (let i = 0; i < EMBERS; i++) {
      const life = 1.2 + hash(one.n, i * 7 + 4) * (EMBER_LIFE - 1.2);
      if (age > life) continue;
      const [x, y, z] = onBody(one.n, i);
      const at = [one.x + x * cos + z * sin, y, one.z - x * sin + z * cos];
      const burst = (1 - Math.exp(-3.5 * age)) / 3.5;
      const push = 0.3 + hash(one.n, i * 7 + 5) * 1.3;
      const around = hash(one.n, i * 7 + 6) * Math.PI * 2;
      at[0] += (x * cos + z * sin) * burst * 2.5 + Math.cos(around) * push * burst;
      at[2] += (-x * sin + z * cos) * burst * 2.5 + Math.sin(around) * push * burst;
      const sink = 0.18 + hash(one.n, i * 3 + 900) * 0.35;
      at[1] = Math.max(0.012, y + (hash(one.n, i * 3 + 901) - 0.25) * burst * 2 - sink * age * age * 0.9);
      const k = age / life;
      put(at, emberColour(k), 3.2 * (1 - k) ** 1.3 * (0.75 + 0.25 * Math.sin(age * 13 + i)), 0.02 + 0.014 * hash(one.n, i + 5000));
    }
    const flare = Math.exp(-age * 5);
    const chest = [one.x, 1.2, one.z];
    put(chest, EMBER_HOT, 3.5 * flare, 0.32);
    put(chest, EMBER, 0.5 * flare, 1.4);
    lights.push({ at: chest, colour: emberColour(age / 2.5).map((c) => c * (1.6 * flare + 0.25 * Math.max(0, 1 - age / 3))), size: 0.4 });
  }

  return {
    points,
    update(history, time) {
      count = 0;
      const lights = [];
      for (const hit of history.hits) wallHit(hit, time, lights);
      for (const one of history.falls) fall(one, time, lights);
      for (const trail of history.trails.values()) {
        const reach = reachOf(trail, time);
        if (!reach?.flying) continue;
        const at = along(trail, reach.head);
        const tint = colourAt(trail.by, 0.04);
        const fresh = brightness(time - trail.born - reach.head / trail.speed);
        put(at, [1, 1, 1], 3.2 * fresh, 0.06);
        put(at, tint, 0.45 * fresh, 0.26);
      }
      return { lights, put };
    },
    finish(camera, height) {
      material.uniforms.uScale.value = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      geometry.setDrawRange(0, count);
      for (const attribute of [position, colour, size]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    },
  };
}
