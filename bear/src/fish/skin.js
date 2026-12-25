import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  abs, cameraPosition, dot, exp, faceDirection, float, floor, fract, fwidth, length, max, mix, mod, mx_noise_float,
  normalize, pow, saturate, select, sin, smoothstep, step, vec2, vec3,
} from 'three/tsl';
import { inView } from '../fur/strands.js';
import { sunWorld } from '../picture/frame.js';

const hash = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));

const byKind = (kind, silver, red, gold) => mix(mix(vec3(...silver), vec3(...red), saturate(kind)), vec3(...gold), saturate(kind.sub(1)));

function spots(at, size, share) {
  const p = at.div(size);
  const cell = floor(p);
  const centre = vec2(hash(cell), hash(cell.add(17.3))).mul(0.5).add(0.25);
  const wide = hash(cell.add(5.1)).mul(0.24).add(0.1);
  const off = fract(p).sub(centre);
  const ragged = mx_noise_float(at.div(size.mul(0.22))).mul(0.07);
  return smoothstep(wide, wide.mul(0.45), length(off).add(ragged)).mul(step(hash(cell.add(9.7)), share));
}

function rimAndBounce(normal, albedo, sunColor) {
  const V = normalize(cameraPosition.sub(here));
  const edge = pow(float(1).sub(saturate(abs(dot(normal, V)))), float(3));
  const towardsSun = saturate(dot(normal, sunWorld).add(0.45));
  const backlit = pow(saturate(dot(V.negate(), sunWorld)), float(2));
  const rim = vec3(sunColor.r, sunColor.g, sunColor.b).mul(edge.mul(towardsSun).mul(backlit.mul(1.6).add(0.45)));
  const bounce = vec3(0.17, 0.27, 0.25).mul(pow(saturate(normal.y.negate().mul(0.75).add(0.25)), float(1.4)));
  return rim.mul(albedo.mul(0.5).add(0.22)).add(bounce.mul(albedo));
}

let here = null;

export function bodyMaterial({ world, normal, along, skin, local, look }, sunColor) {
  here = world;
  const x = skin.x;
  const arc = skin.y;
  const phi = skin.z;
  const part = skin.w;
  const kind = look.x;
  const seed = look.y;
  const v = phi.div(Math.PI);
  const isEye = step(1.5, part).mul(step(part, 2.5));
  const isMouth = step(0.5, part).mul(step(part, 1.5));
  const isTooth = step(2.5, part);

  const gillEdge = sin(phi.mul(1.06).min(Math.PI)).mul(0.042).add(0.198);
  const behindGill = x.sub(gillEdge);
  const head = smoothstep(0.004, -0.004, behindGill);

  const grid = vec2(x.div(0.0095), arc.div(0.0078));
  const shifted = vec2(grid.x.add(mod(floor(grid.y), 2).mul(0.5)), grid.y);
  const cell = floor(shifted);
  const f = fract(shifted).sub(0.5);
  const one = hash(cell.add(seed.mul(31)));
  const two = hash(cell.add(seed.mul(31)).add(41.7));
  const fine = smoothstep(0.9, 0.3, max(fwidth(grid.x), fwidth(grid.y))).mul(float(1).sub(head));
  const rimOfScale = smoothstep(0.3, 0.52, length(vec2(f.x.add(0.14), f.y.mul(0.85)))).mul(fine);

  const blotch = mx_noise_float(vec3(x.mul(11), arc.mul(22), seed.mul(19)));
  const mottle = mx_noise_float(vec3(x.mul(38), arc.mul(60), seed.mul(7)));
  const grain = mx_noise_float(vec3(x.mul(190), arc.mul(230), seed.mul(3)));
  const level = v.add(blotch.mul(0.045)).add(mottle.mul(0.022)).add(one.sub(0.5).mul(0.035).mul(fine));
  const onBack = smoothstep(0.37, 0.2, level);
  const onBelly = smoothstep(0.66, 0.84, level);
  const flank = byKind(kind, [0.4, 0.43, 0.43], [0.36, 0.035, 0.018], [0.78, 0.47, 0.085]);
  const back = byKind(kind, [0.014, 0.034, 0.027], [0.085, 0.022, 0.012], [0.1, 0.062, 0.01]);
  const belly = byKind(kind, [0.7, 0.71, 0.66], [0.42, 0.19, 0.14], [0.8, 0.66, 0.32]);
  const band = exp(level.sub(0.52).div(0.1).pow(2).negate()).mul(blotch.mul(0.45).add(0.7));
  const banded = mix(flank, byKind(kind, [0.45, 0.2, 0.2], [0.43, 0.028, 0.02], [0.82, 0.3, 0.07]), band.mul(0.75).clamp(0, 1));
  const coat = mix(mix(banded, back, onBack), belly, onBelly);

  const headTop = byKind(kind, [0.035, 0.06, 0.048], [0.04, 0.085, 0.036], [0.16, 0.1, 0.018]);
  const cheek = byKind(kind, [0.36, 0.39, 0.39], [0.09, 0.14, 0.06], [0.7, 0.45, 0.11]);
  const jawPale = byKind(kind, [0.55, 0.55, 0.5], [0.4, 0.38, 0.28], [0.76, 0.6, 0.3]);
  const headSkin = mix(mix(cheek, headTop, smoothstep(0.46, 0.22, level.add(smoothstep(0.1, 0.02, x).mul(-0.12)))), jawPale, smoothstep(0.66, 0.8, level));
  const tone = mix(coat, headSkin, head);

  const spotted = spots(vec2(x, arc), float(0.026), mix(float(0.5), float(0.7), saturate(kind.sub(1))))
    .add(spots(vec2(x, arc).add(3.7), float(0.0135), float(0.3))).clamp(0, 1)
    .mul(smoothstep(0.4, 0.28, level)).mul(smoothstep(0.05, 0.09, x));
  const lateral = smoothstep(0.011, 0.003, abs(v.sub(0.47).sub(sin(x.mul(4.2)).mul(0.025)))).mul(float(1).sub(head));
  const gillLine = exp(behindGill.sub(0.004).div(0.0048).pow(2).negate()).mul(smoothstep(0.14, 0.3, v)).mul(smoothstep(0.97, 0.82, v));
  const preLine = exp(x.sub(gillEdge.sub(0.052)).div(0.0035).pow(2).negate()).mul(smoothstep(0.3, 0.45, v)).mul(smoothstep(0.85, 0.7, v));
  const at = vec2(local.x, local.y);
  const nostril = smoothstep(0.0055, 0.0025, length(at.sub(vec2(0.5 - 0.036, 0.017)).mul(vec2(0.8, 1.2))));
  const eyeSocket = smoothstep(0.029, 0.019, length(at.sub(vec2(0.5 - 0.074, 0.0115))));
  const lipLine = smoothstep(0.0042, 0.0012, abs(local.y.sub(mix(float(-0.008), float(-0.026), saturate(x.div(0.118)))))).mul(smoothstep(0.125, 0.1, x));

  const painted = tone.mul(mottle.mul(0.2).add(1)).mul(grain.mul(0.16).add(1)).mul(one.sub(0.5).mul(0.34).mul(fine).add(1))
    .mul(float(1).sub(rimOfScale.mul(0.3)))
    .mul(float(1).sub(spotted.mul(0.9)))
    .mul(float(1).sub(lateral.mul(mix(float(0.35), float(0.18), fine.mul(step(0.5, fract(x.div(0.0095))))))))
    .mul(float(1).sub(gillLine.mul(0.7))).mul(float(1).sub(preLine.mul(0.3)))
    .mul(float(1).sub(nostril.mul(0.9))).mul(float(1).sub(eyeSocket.mul(0.45))).mul(float(1).sub(lipLine.mul(0.6)));

  const u = vec2(skin.x, skin.y);
  const r = length(u);
  const streak = mx_noise_float(vec2(u.x, u.y).div(r.add(0.001)).mul(9)).mul(0.5).add(1);
  const ring = byKind(kind, [0.62, 0.48, 0.14], [0.55, 0.36, 0.06], [0.75, 0.5, 0.08]).mul(streak);
  const iris = mix(mix(vec3(0.001, 0.001, 0.001), ring, smoothstep(0.43, 0.49, r)), vec3(0.03, 0.035, 0.028), smoothstep(0.66, 0.84, r));

  const albedo = select(isEye.greaterThan(0.5), iris,
    select(isMouth.greaterThan(0.5), vec3(0.11, 0.016, 0.012).mul(mottle.mul(0.4).add(1)),
      select(isTooth.greaterThan(0.5), vec3(0.55, 0.5, 0.36), painted))).toVar();

  const material = new MeshPhysicalNodeMaterial();
  const silvered = mix(mix(float(0.62), float(0.2), onBack), float(0.2), onBelly).mul(float(1).sub(head.mul(0.3)));
  const metal = mix(silvered, silvered.mul(0.4), saturate(kind).mul(saturate(float(2).sub(kind))));
  const soft = step(0.5, part).oneMinus();
  material.colorNode = albedo;
  material.metalnessNode = mix(metal, float(0.85), saturate(kind.sub(1)).mul(float(1).sub(head.mul(0.3)))).mul(soft).mul(float(1).sub(spotted));
  material.roughnessNode = select(isEye.greaterThan(0.5), float(0.04), mix(float(0.3), float(0.42), onBack).add(one.sub(0.5).mul(0.2).mul(fine)).add(mottle.mul(0.06)));
  material.clearcoatNode = mix(float(1), float(0.5), isMouth);
  material.clearcoatRoughnessNode = select(isEye.greaterThan(0.5), float(0.02), float(0.09).add(mx_noise_float(vec3(x.mul(60), arc.mul(60), seed)).mul(0.05)));

  const T = normalize(along);
  const B = normalize(normal.cross(T));
  const scaly = float(1).sub(isEye).mul(fine);
  const tilted = normalize(normal
    .add(T.mul(f.x.mul(0.34).add(one.sub(0.5).mul(0.55)).mul(scaly)))
    .add(B.mul(f.y.mul(0.16).add(two.sub(0.5).mul(0.55)).mul(scaly)))
    .add(T.mul(gillLine.mul(0.8))));
  material.normalNode = inView(tilted.mul(faceDirection));
  const smooth = normalize(normal.add(T.mul(mottle.mul(0.05))).add(B.mul(blotch.mul(0.06))));
  material.clearcoatNormalNode = inView(smooth.mul(faceDirection));

  const V = normalize(cameraPosition.sub(world));
  // Painted in, because the sky itself is too dim to give an eye its catch of light.
  const glint = smoothstep(0.965, 0.992, dot(normal, normalize(V.add(vec3(-0.35, 0.75, 0.0))))).mul(isEye).mul(0.7);
  const mirrorUp = saturate(dot(tilted, normalize(V.add(sunWorld))));
  const sparkle = pow(mirrorUp, float(60)).mul(step(0.62, two)).mul(fine).mul(soft).mul(float(1).sub(onBack.mul(0.8))).mul(0.9);
  material.emissiveNode = rimAndBounce(normal, albedo, sunColor).mul(float(1).sub(isEye.mul(0.8)))
    .add(mix(albedo, vec3(1), 0.45).mul(sparkle)).add(vec3(glint));
  return material;
}

export function finMaterial({ world, normal, skin, look }, sunColor) {
  here = world;
  const u = skin.x;
  const t = skin.y;
  const id = skin.z;
  const rays = skin.w;
  const kind = look.x;
  const seed = look.y;
  const isTail = step(id, 0.5);
  const fleshy = step(1.5, id).mul(step(id, 2.5));

  const across = u.mul(rays).add(sin(t.mul(7).add(u.mul(23))).mul(0.06).mul(t));
  const from = abs(fract(across).sub(0.5));
  const fork = abs(fract(across.mul(2)).sub(0.5));
  const thickness = mix(float(0.2), float(0.07), t);
  const ray = smoothstep(thickness, thickness.mul(0.3), from)
    .max(smoothstep(0.16, 0.05, fork).mul(smoothstep(0.5, 0.75, t)).mul(0.7)).mul(float(1).sub(fleshy));
  const tear = mx_noise_float(vec2(u.mul(rays).mul(1.9), seed.mul(13).add(id)));
  const edge = float(0.97).add(tear.mul(0.07)).sub(from.mul(mix(float(0.16), float(0.08), isTail)).mul(float(1).sub(fleshy)));

  const root = byKind(kind, [0.05, 0.075, 0.055], [0.24, 0.035, 0.018], [0.34, 0.19, 0.028]);
  const outer = byKind(kind, [0.14, 0.15, 0.13], [0.2, 0.035, 0.022], [0.7, 0.36, 0.055]);
  const dark = smoothstep(0.55, 1, t).mul(isTail).mul(0.45);
  const spotted = spots(vec2(u.mul(rays).div(12), t.mul(0.35)), float(0.07), float(0.4)).mul(isTail.add(step(id, 1.5).mul(step(0.5, id))));
  const albedo = mix(root, outer, smoothstep(0.1, 0.7, t)).mul(float(1).sub(dark)).mul(float(1).sub(spotted.mul(0.8)))
    .mul(mix(float(1.1), float(0.6), ray)).mul(mx_noise_float(vec2(u.mul(40), t.mul(18))).mul(0.2).add(1));

  const material = new MeshStandardNodeMaterial({ side: 2, transparent: true });
  material.colorNode = albedo;
  material.roughnessNode = float(0.24);
  const ridged = normalize(normal.add(normalize(world.dFdx()).mul(fract(across).sub(0.5).mul(ray).mul(0.5))));
  material.normalNode = inView(ridged.mul(faceDirection));
  const V = normalize(cameraPosition.sub(world));
  const through = pow(saturate(dot(V.negate(), sunWorld)), float(3)).mul(2.2).add(0.3);
  const glow = vec3(sunColor.r, sunColor.g, sunColor.b).mul(albedo).mul(through).mul(float(1).sub(ray.mul(0.6))).mul(float(1).sub(fleshy.mul(0.7)));
  material.emissiveNode = glow.add(rimAndBounce(normal.mul(faceDirection), albedo, sunColor).mul(0.6));
  const sheer = mix(mix(float(0.93), float(0.6), smoothstep(0.1, 0.9, t)), float(0.97), ray.max(fleshy));
  material.opacityNode = sheer.mul(step(t, edge));
  material.alphaTest = 0.05;
  material.forceSinglePass = true;
  return material;
}
