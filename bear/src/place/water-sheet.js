import { BufferAttribute, BufferGeometry, Mesh } from 'three/webgpu';
import { attribute, cameraViewMatrix, exp, float, mix, normalGeometry, normalize, positionGeometry, positionView, positionWorld, screenUV, smoothstep, varying, vec2, vec3, viewportSharedTexture } from 'three/tsl';
import { inView } from '../fur/strands.js';
import { duskTint, ownSpeed } from '../picture/frame.js';
import { PAW_STONES } from './river-stones.js';
import { A_FROM, A_TO, NOTCHES, flowLine, fluxAt, lipAt } from './river-shape.js';
import { WaterMaterial, mirrored, viewZAt, wading, waterTime } from './water-kit.js';

function columns() {
  const out = [];
  for (let a = A_FROM; a < A_TO; a += Math.abs(a) < 2.4 ? 0.028 : 0.055) out.push(a);
  out.push(A_TO);
  return out;
}

export function sheetGeometry() {
  const across = columns();
  const lines = across.map((a) => flowLine(a));
  const positions = [];
  const flow = [];
  const more = [];
  const index = [];
  const add = (layer) => {
    const from = layer ? lines[0].findIndex((row) => row.fall > 0) - 4 : 0;
    const rows = lines[0].length - from;
    const first = positions.length / 3;
    lines.forEach((line, i) => {
      const lip = lipAt(across[i]);
      const q = fluxAt(across[i]);
      for (let j = from; j < line.length; j++) {
        const row = line[j];
        const out = layer ? 0.035 + 0.11 * row.fall : 0;
        positions.push(row.x + lip.nx * out, row.y - (layer ? 0.004 : 0), -(row.u + lip.nu * out));
        flow.push(across[i], row.tau, row.speed, row.fall);
        more.push(q, layer, row.n, Math.min(1, Math.max(0, Math.min(across[i] - A_FROM, A_TO - across[i]) / 0.5)));
      }
    });
    for (let i = 0; i < across.length - 1; i++) {
      for (let j = 0; j < rows - 1; j++) {
        const a = first + i * rows + j;
        index.push(a, a + rows, a + 1, a + 1, a + rows, a + rows + 1);
      }
    }
  };
  add(0);
  add(1);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('flow', new BufferAttribute(new Float32Array(flow), 4));
  geometry.setAttribute('more', new BufferAttribute(new Float32Array(more), 4));
  geometry.setIndex(new BufferAttribute(new Uint32Array(index), 1));
  geometry.computeVertexNormals();
  return geometry;
}

const sq = (v) => v.mul(v);
const bump = (v) => exp(sq(v).negate());

// Less than 1 is on a stone, a little wobbled so that the collar of water round it is no ellipse.
function onStones(p) {
  return PAW_STONES.reduce((nearest, stone) => {
    const dx = p.x.sub(stone.x);
    const dz = p.y.sub(stone.z);
    const [c, s] = [Math.cos(stone.turn), Math.sin(stone.turn)];
    const off = vec2(dx.mul(c).sub(dz.mul(s)).div(stone.wide), dx.mul(s).add(dz.mul(c)).div(stone.long));
    return nearest.min(off.length().add(dx.mul(31).add(dz.mul(17)).sin().mul(0.06)).add(dz.mul(43).sub(dx.mul(23)).sin().mul(0.04)));
  }, float(9));
}

const notchesAt = (a) => NOTCHES.reduce((most, [at]) => most.max(bump(a.sub(at).div(0.22))), float(0));

function paws(p, noise) {
  let height = float(0);
  let white = float(0);
  for (const paw of wading) {
    const dx = p.x.sub(paw.x);
    const du = paw.y.sub(p.y);
    const heap = bump(dx.div(0.115)).mul(bump(du.add(0.075).sub(sq(dx).mul(3.5)).div(0.038)));
    const behind = smoothstep(-0.06, 0.1, du);
    const arm = dx.abs().sub(du.max(0).mul(0.42).add(0.095));
    const wake = bump(arm.div(0.024)).mul(behind).mul(exp(du.max(0).div(-0.42)));
    const hollow = bump(dx.div(0.07)).mul(bump(du.sub(0.22).div(0.11)));
    const far = vec2(dx, du.sub(0.05)).length();
    const age = paw.w;
    // Out of round, because a perfect circle reads as drawn.
    const broken = smoothstep(0.38, 0.68, noise(p.mul(2.7).add(paw.x)).level(1).g);
    const ring = bump(far.add(dx.mul(37).add(du.mul(23)).sin().mul(0.022)).sub(age.mul(0.7).add(0.09)).div(0.05)).mul(exp(age.div(-0.34))).mul(far.sub(age.mul(0.7)).mul(95).cos()).mul(broken);
    height = height.add(heap.mul(0.022).add(wake.mul(0.009)).sub(hollow.mul(0.006)).add(ring.mul(0.008)).mul(paw.z));
    white = white.add(heap.mul(0.6).add(wake.mul(0.45)).add(hollow.mul(0.2)).mul(paw.z));
  }
  return { height, white };
}

export function createSheet(geometry, noise) {
  const flow = attribute('flow', 'vec4');
  const more = attribute('more', 'vec4');
  const F = varying(flow);
  const M = varying(more);
  const [a, tau, speed, fall] = [F.x, F.y, F.z, F.w];
  const [q, layer, n, ends] = [M.x, M.y, M.z, M.w];
  const s = tau.sub(waterTime);

  const ripples = (at, from) => noise(vec2(at.x.div(0.83), from.div(1.25))).r.sub(0.5).mul(0.012)
    .add(noise(vec2(at.x.div(0.31).add(at.y.mul(0.9)), from.div(0.52))).g.sub(0.5).mul(0.0032));

  const vFlow = flow.y.sub(waterTime);
  const flat = float(1).sub(smoothstep(0, 0.08, flow.w));
  // Heaped unevenly on the edge, so that its outline is no ruled line.
  const humps = noise(vec2(flow.x.div(1.7), vFlow.div(4))).level(1).g.sub(0.5).mul(0.075).mul(smoothstep(-0.34, -0.04, more.z));
  // Swollen before it goes over, because a flat edge reads as a ruled band; most where a notch draws the water off.
  const bulge = bump(more.z.add(0.11).div(0.085)).mul(notchesAt(flow.x).mul(0.026).add(0.006));
  const offStone = smoothstep(0.85, 1.3, onStones(positionGeometry.xz));
  const lifted = ripples(vec2(flow.x, more.z), vFlow).add(paws(positionGeometry.xz, noise).height).add(humps).mul(offStone.mul(0.75).add(0.25)).add(bulge).mul(flat);
  const swing = noise(vec2(flow.x.div(1.9), vFlow.div(0.9))).level(2).g.sub(0.5).mul(0.3)
    .add(noise(vec2(flow.x.div(0.55), vFlow.div(0.33))).level(1).r.sub(0.5).mul(0.11)).mul(smoothstep(0.02, 0.6, flow.w));
  const position = positionGeometry.add(vec3(0, lifted, 0)).add(normalGeometry.mul(swing));

  const world = positionWorld;
  const warp = noise(vec2(a.div(2.3), s.div(2.6))).r.sub(0.5);
  const wa = a.add(warp.mul(0.22)).add(layer.mul(0.43));
  const wide = noise(vec2(wa.div(1.9), s.div(2.4))).g;
  const mid = noise(vec2(wa.div(0.66), s.div(0.92))).r;
  const fine = noise(vec2(wa.div(0.24), s.div(0.34))).a;
  const thread = noise(vec2(wa.div(0.42), s.div(1.3))).g;
  const strands = mid.mul(0.45).add(thread.mul(0.3)).add(fine.mul(0.25));
  const aerated = smoothstep(0.03, 0.42, fall);
  const falling = smoothstep(0.004, 0.11, fall);

  const notch = notchesAt(a);
  const thick = q.add(wide.sub(0.5).mul(1.1)).add(warp.mul(0.5));
  const low = mix(float(0.2), float(0.62), fall.pow(1.1));
  const cover = smoothstep(low.sub(0.09), low.add(0.11), strands.mul(0.55).add(thick.mul(0.42)));
  const foamy = smoothstep(mix(float(0.7), float(0.42), aerated), mix(float(0.92), float(0.68), aerated), strands.add(q.sub(0.75).mul(0.22)))
    .mul(smoothstep(0.012, 0.09, fall.add(mid.sub(0.5).mul(0.08))))
    .mul(float(1).sub(notch.mul(smoothstep(0.3, 0.06, fall))));

  const near = paws(world.xz, noise);
  const here = smoothstep(0, -0.45, n);
  const rim = smoothstep(-0.3, -0.02, n).mul(smoothstep(0.66, 0.9, noise(vec2(a.div(0.53).add(warp), s.div(0.7))).g.add(mid.sub(0.5).mul(0.4)))).mul(0.45);
  const parted = smoothstep(0.75, 0.25, q).mul(smoothstep(-0.55, -0.1, n)).mul(smoothstep(0.35, 0.85, mid.mul(0.6).add(fine.mul(0.4)))).mul(0.45).mul(smoothstep(0.05, 0.25, q));
  const drifting = noise(world.xz.mul(2.9).add(vec2(waterTime.mul(0.3), waterTime.mul(0.9)))).g;
  const soft = noise(world.xz.mul(vec2(3.6, 2.4)).add(vec2(0, waterTime.mul(1.3)))).r;
  const stone = onStones(world.xz);
  // Only a thin torn collar, because more foam round the stones reads as confetti.
  const collar = bump(stone.sub(1.1).div(0.09)).mul(smoothstep(0.55, 0.95, soft.add(drifting.sub(0.5).mul(0.7))))
    .mul(noise(world.xz.mul(11).add(vec2(0, waterTime.mul(2.6)))).a);
  const bubbles = near.white.mul(smoothstep(0.3, 0.9, soft.add(drifting.sub(0.5)))).mul(smoothstep(0.8, 1.15, stone)).mul(0.6).add(collar.mul(0.55));
  const upperWhite = bubbles.add(rim.add(parted).mul(float(1).sub(notch))).clamp(0, 1).mul(float(1).sub(falling));

  const white = foamy.mul(falling).add(upperWhite).clamp(0, 1);
  const front = smoothstep(0.57, 0.72, strands.add(fine.sub(0.5).mul(0.5))).mul(smoothstep(0.05, 0.25, fall)).mul(q.mul(0.85));
  // Ragged at the foot, so that it ends in no line.
  const foot = smoothstep(1.02, 0.8, fall.add(fine.sub(0.5).mul(0.35)));
  const sheer = mix(float(1), cover.mul(mix(float(0.4), float(0.93), white)), falling);
  const alpha = mix(sheer.mul(mix(float(1), smoothstep(0.04, 0.3, q), falling)), front, layer).mul(foot).mul(ends);

  const E = 0.012;
  const height = (p, at, from) => ripples(at, from).mul(float(1).sub(notch.mul(0.7))).add(paws(p, noise).height);
  const h0 = height(world.xz, vec2(a, n), s);
  const hx = height(world.xz.add(vec2(E, 0)), vec2(a.add(E), n), s);
  const hz = height(world.xz.add(vec2(0, E)), vec2(a, n), s.add(E / 0.7));
  const upright = normalize(vec3(h0.sub(hx).div(E), 1, h0.sub(hz).div(E)));
  const shape = varying(normalize(normalGeometry));
  const relief = vec3(
    noise(vec2(wa.div(0.66).add(0.03), s.div(0.92))).r.sub(mid).mul(4.5),
    noise(vec2(wa.div(0.66), s.div(0.92).add(0.035))).r.sub(mid).mul(3),
    noise(vec2(wa.div(0.24).add(0.07), s.div(0.34))).a.sub(fine).mul(1.6),
  );
  const normal = normalize(mix(upright, normalize(shape.add(relief)), falling));

  const bend = inView(normal.sub(vec3(0, 1, 0))).xy.mul(vec2(0.024, -0.024)).mul(float(1).sub(falling));
  const through = positionView.z.sub(viewZAt(screenUV.add(bend)));
  const uv = through.greaterThan(0).select(screenUV.add(bend), screenUV);
  const depth = positionView.z.sub(viewZAt(uv)).max(0).min(3);
  // Taken no deeper than a little over a metre, because through the air past the lip it turned a vivid green.
  const passed = exp(vec3(-0.95, -0.62, -0.82).mul(depth.min(1.1)));
  const seen = viewportSharedTexture(uv).rgb.mul(passed).add(vec3(0.014, 0.022, 0.015).mul(float(1).sub(passed.g)));
  const mirror = mirrored(normal, noise);
  const clear = mix(seen, mirror.color, mirror.fresnel);
  const glass = vec3(0.022, 0.04, 0.028).mul(mid.mul(1.2).add(0.4)).add(mirror.color.mul(mirror.fresnel.mul(0.8).add(thread.mul(0.06))));
  const body = mix(clear, glass, smoothstep(0.02, 0.2, fall).max(smoothstep(-0.16, 0.0, n).mul(0.85)));

  const material = new WaterMaterial({
    albedo: vec3(0.62, 0.68, 0.7).mul(white).mul(mix(float(0.55), float(1.15), fine)),
    normal: inView(normal),
    thin: white.mul(0.45).mul(falling).add(upperWhite.mul(0.1)),
    gloss: mix(float(5), float(0.3), white),
  }, 'sheet');
  material.positionNode = position;
  material.normalNode = inView(normal);
  material.emissiveNode = body.mul(float(1).sub(white.mul(0.85))).mul(duskTint);
  material.opacityNode = alpha;
  material.transparent = true;
  material.forceSinglePass = true;
  material.side = 2;
  material.alphaTest = 0.012;
  material.mrtNode = ownSpeed(positionWorld, positionWorld);

  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { receiveShadow: true, frustumCulled: false, renderOrder: 1 });
  return mesh;
}
