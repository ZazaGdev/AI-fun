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

function rimAndBounce(normal, albedo, sunColor, wet = float(1)) {
  const V = normalize(cameraPosition.sub(here));
  // The open sky and the white of the falls mirrored in the slime, which the dim sky alone does not show.
  const ray = normal.mul(dot(normal, V).mul(2)).sub(V);
  const broken = mx_noise_float(ray.mul(5)).mul(0.6).add(mx_noise_float(ray.mul(13)).mul(0.4)).add(0.75).clamp(0, 1.4);
  const fresnel = pow(float(1).sub(saturate(dot(normal, V))), float(4)).mul(0.6).add(0.05);
  const sheen = vec3(0.75, 0.9, 1.05).mul(smoothstep(0.35, 0.95, ray.y).mul(0.75).add(smoothstep(0.3, 0.0, abs(ray.y.add(0.25))).mul(0.15)))
    .mul(broken).mul(fresnel).mul(wet);
  const edge = pow(float(1).sub(saturate(abs(dot(normal, V)))), float(4));
  const towardsSun = saturate(dot(normal, sunWorld).add(0.45));
  const backlit = pow(saturate(dot(V.negate(), sunWorld)), float(2));
  const rim = vec3(sunColor.r, sunColor.g, sunColor.b).mul(edge.mul(towardsSun).mul(backlit.mul(1.6).add(0.45)));
  const bounce = vec3(0.13, 0.21, 0.19).mul(pow(saturate(normal.y.negate().mul(0.75).add(0.25)), float(1.4)));
  return rim.mul(albedo.mul(0.6).add(0.08)).add(bounce.mul(albedo)).add(sheen);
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
  const isMouth = step(0.2, part).mul(step(part, 1.5));
  const isTooth = step(2.5, part);

  const gillEdge = sin(phi.mul(1.06).min(Math.PI)).mul(0.042).add(0.198);
  const behindGill = x.sub(gillEdge);
  const ragged = mx_noise_float(vec3(x.mul(70), arc.mul(70), seed.mul(5)));
  const head = smoothstep(0.045, -0.028, behindGill.add(ragged.mul(0.014)));

  const grid = vec2(x.div(0.0086), arc.div(0.0071)).add(mx_noise_float(vec3(x.mul(55), arc.mul(55), seed)).mul(0.3));
  // Bent by the height within the row, so that each scale has a round free edge and no square one.
  const inRow = fract(grid.y).sub(0.5);
  const shifted = vec2(grid.x.add(mod(floor(grid.y), 2).mul(0.5)).add(inRow.mul(inRow).mul(1.9)), grid.y);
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
  // The silver fish's back reaches lower, because a pale fish is lost against the foam.
  const onBack = smoothstep(0.37, 0.2, level.sub(saturate(float(1).sub(kind)).mul(0.13)));
  const onBelly = smoothstep(0.66, 0.84, level);
  const flank = byKind(kind, [0.15, 0.2, 0.215], [0.27, 0.035, 0.022], [0.78, 0.47, 0.085]);
  const back = byKind(kind, [0.01, 0.028, 0.034], [0.055, 0.024, 0.014], [0.1, 0.062, 0.01]);
  const belly = byKind(kind, [0.17, 0.2, 0.19], [0.36, 0.2, 0.16], [0.8, 0.66, 0.32]);
  const band = exp(level.sub(0.52).div(0.1).pow(2).negate()).mul(blotch.mul(0.45).add(0.7));
  const banded = mix(flank, byKind(kind, [0.36, 0.16, 0.17], [0.43, 0.028, 0.02], [0.82, 0.3, 0.07]), band.mul(0.75).clamp(0, 1));
  // Dusky patches, because one even colour reads as moulded plastic.
  const dusk = smoothstep(0.0, 0.55, mx_noise_float(vec3(x.mul(17), arc.mul(27), seed.mul(29))).add(mottle.mul(0.4)));
  const patched = mix(banded, banded.mul(byKind(kind, [0.62, 0.66, 0.6], [0.4, 0.62, 0.75], [0.75, 0.66, 0.5])), dusk.mul(0.8));
  const coat = mix(mix(patched, back, onBack), belly, onBelly);

  const headTop = byKind(kind, [0.016, 0.038, 0.042], [0.04, 0.085, 0.036], [0.16, 0.1, 0.018]);
  const cheek = byKind(kind, [0.1, 0.14, 0.15], [0.09, 0.14, 0.06], [0.7, 0.45, 0.11]);
  const jawPale = byKind(kind, [0.15, 0.17, 0.155], [0.28, 0.26, 0.18], [0.7, 0.52, 0.22]);
  const headSkin = mix(mix(cheek, headTop, smoothstep(0.46, 0.22, level.add(smoothstep(0.1, 0.02, x).mul(-0.12)))), jawPale, smoothstep(0.66, 0.8, level));
  const freckled = headSkin.mul(mottle.mul(0.3).add(blotch.mul(0.25)).add(1));
  const tone = mix(coat, freckled, head);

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

  // Pores and the plates of the skull, because a head left smooth reads as moulded.
  const pores = mx_noise_float(vec3(x.mul(330), arc.mul(330), seed)).mul(head);
  const plates = mx_noise_float(vec3(x.mul(46), arc.mul(52), seed.mul(11))).mul(head);

  // Marked unevenly, because an even coat reads as moulded plastic.
  const scratchAt = vec2(x.mul(34).add(arc.mul(9)), arc.mul(210).sub(x.mul(60)));
  const scratch = smoothstep(0.075, 0.0, abs(mx_noise_float(scratchAt.add(seed.mul(17))))).mul(smoothstep(0.25, 0.5, mx_noise_float(vec3(x.mul(21), arc.mul(34), seed.mul(3))))).mul(float(1).sub(head.mul(0.6)));
  const worn = smoothstep(0.22, 0.5, mx_noise_float(vec3(x.mul(26), arc.mul(38), seed.mul(41))).add(grain.mul(0.25))).mul(float(1).sub(head));
  const blot = smoothstep(0.36, 0.5, mx_noise_float(vec3(x.mul(52), arc.mul(64), seed.mul(53))).add(mottle.mul(0.3))).mul(smoothstep(0.78, 0.45, v));
  const marked = mix(tone, tone.mul(vec3(0.62, 0.95, 1.1)).add(vec3(0.055, 0.04, 0.03)), worn.mul(0.75)).mul(float(1).sub(blot.mul(0.6))).add(vec3(0.16, 0.13, 0.11).mul(scratch));

  const painted = marked.mul(mottle.mul(0.2).add(1)).mul(grain.mul(0.16).add(1)).mul(one.sub(0.5).mul(0.13).mul(fine).add(1))
    .mul(float(1).sub(rimOfScale.mul(0.24)))
    .mul(float(1).sub(spotted.mul(0.9)))
    .mul(float(1).sub(lateral.mul(mix(float(0.35), float(0.18), fine.mul(step(0.5, fract(x.div(0.0095))))))))
    .mul(float(1).sub(gillLine.mul(0.4))).mul(float(1).sub(preLine.mul(0.25)))
    .mul(plates.mul(0.42).add(pores.mul(0.36)).add(1))
    .mul(float(1).sub(exp(length(at.sub(vec2(0.5 - 0.082, 0.031)).mul(vec2(0.6, 1.8))).div(0.018).pow(2).negate()).mul(0.45)))
    .mul(float(1).sub(exp(length(at.sub(vec2(0.5 - 0.135, -0.022)).mul(vec2(0.55, 1.1))).div(0.022).pow(2).negate()).mul(head).mul(0.28)))
    .mul(float(1).sub(nostril.mul(0.9))).mul(float(1).sub(eyeSocket.mul(0.45))).mul(float(1).sub(lipLine.mul(0.6)));

  const u = vec2(skin.x, skin.y);
  const r = length(u);
  const streak = mx_noise_float(vec2(u.x, u.y).div(r.add(0.001)).mul(9)).mul(0.5).add(1);
  const ring = byKind(kind, [0.62, 0.48, 0.14], [0.55, 0.36, 0.06], [0.75, 0.5, 0.08]).mul(streak);
  const iris = mix(mix(vec3(0.001, 0.001, 0.001), ring, smoothstep(0.43, 0.49, r)), vec3(0.03, 0.035, 0.028), smoothstep(0.66, 0.84, r));

  const albedo = select(isEye.greaterThan(0.5), iris,
    select(isMouth.greaterThan(0.5), vec3(0.052, 0.017, 0.017).mul(mottle.mul(0.5).add(1)),
      select(isTooth.greaterThan(0.5), vec3(0.34, 0.29, 0.19), painted))).toVar();

  const material = new MeshPhysicalNodeMaterial();
  const silvered = mix(mix(float(0.62), float(0.2), onBack), float(0.2), onBelly).mul(float(1).sub(head.mul(0.3)));
  const metal = mix(silvered.mul(0.55), silvered.mul(0.4), saturate(kind));
  const soft = step(0.2, part).oneMinus();
  // Less mirroring when lying, because a flank turned to the open sky washes out to plastic.
  const lying = look.w;
  material.colorNode = albedo.mul(float(1).sub(lying.mul(0.3)));
  material.metalnessNode = mix(metal, float(0.85), saturate(kind.sub(1)).mul(float(1).sub(head.mul(0.3)))).mul(soft).mul(float(1).sub(spotted)).mul(float(1).sub(worn.mul(0.6))).mul(float(1).sub(lying.mul(0.85)));
  material.roughnessNode = select(isEye.greaterThan(0.5), float(0.04), mix(float(0.3), float(0.42), onBack).add(one.sub(0.5).mul(0.2).mul(fine)).add(mottle.mul(0.06)));
  material.clearcoatNode = mix(float(1), float(0.25), isMouth.add(isTooth)).mul(float(1).sub(lying.mul(0.82)));
  // Shaded below, because the sky's light has bright ground under it and a fish in the air has dark water.
  const under = saturate(normal.y.negate()).mul(mix(float(0.62), float(0.4), saturate(kind)));
  material.aoNode = float(1).sub(lying.mul(0.55).max(isMouth.mul(0.75)).max(under));
  material.specularIntensityNode = float(1).sub(isMouth.mul(0.88));
  material.clearcoatRoughnessNode = select(isEye.greaterThan(0.5), float(0.02), float(0.09).add(mx_noise_float(vec3(x.mul(60), arc.mul(60), seed)).mul(0.05)).add(select(isMouth.greaterThan(0.5), float(0.03), one.sub(0.5).mul(0.12).mul(fine))));

  const T = normalize(along);
  const B = normalize(normal.cross(T));
  const scaly = float(1).sub(isEye).mul(fine);
  const tilted = normalize(normal
    .add(T.mul(f.x.mul(0.34).add(one.sub(0.5).mul(0.55)).mul(scaly)))
    .add(B.mul(f.y.mul(0.16).add(two.sub(0.5).mul(0.55)).mul(scaly)))
    .add(T.mul(gillLine.mul(0.35).add(preLine.mul(0.4))))
    .add(T.mul(pores.mul(0.22).add(plates.mul(0.3)))).add(B.mul(plates.mul(-0.25))));
  material.normalNode = inView(tilted.mul(faceDirection));
  // Broken by the scales, because otherwise the wet highlight is one smooth stripe.
  const smooth = normalize(normal.add(T.mul(mottle.mul(0.05).add(plates.mul(0.3)).add(pores.mul(0.12)).add(gillLine.mul(0.22)).add(one.sub(0.5).mul(0.16).mul(fine)))).add(B.mul(blotch.mul(0.06).add(plates.mul(-0.22)).add(two.sub(0.5).mul(0.16).mul(fine)))));
  material.clearcoatNormalNode = inView(smooth.mul(faceDirection));

  const V = normalize(cameraPosition.sub(world));
  // Painted in, because the sky itself is too dim to give an eye its catch of light.
  const glint = smoothstep(0.965, 0.992, dot(normal, normalize(V.add(vec3(-0.35, 0.75, 0.0))))).mul(isEye).mul(0.7);
  const mirrorUp = saturate(dot(tilted, normalize(V.add(sunWorld))));
  const sparkle = pow(mirrorUp, float(60)).mul(step(0.62, two)).mul(fine).mul(soft).mul(float(1).sub(onBack.mul(0.8))).mul(0.9);
  material.emissiveNode = rimAndBounce(smooth.add(tilted).normalize(), albedo, sunColor, mix(float(0.55), float(1), smoothstep(0.15, 0.4, level)).mul(mix(float(0.4), float(1), saturate(kind)))).mul(float(1).sub(isEye.mul(0.8))).mul(float(1).sub(isMouth.mul(0.92))).mul(float(1).sub(isTooth.mul(0.9)))
    .mul(float(1).sub(lying.mul(0.7)))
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
  const edge = float(0.95).add(tear.mul(0.12)).sub(from.mul(mix(float(0.24), float(0.13), isTail)).mul(float(1).sub(fleshy)));

  const root = byKind(kind, [0.035, 0.055, 0.042], [0.15, 0.032, 0.02], [0.3, 0.17, 0.028]);
  const outer = byKind(kind, [0.11, 0.12, 0.1], [0.085, 0.032, 0.026], [0.55, 0.28, 0.045]);
  const dark = smoothstep(0.55, 1, t).mul(0.55);
  const spotted = spots(vec2(u.mul(rays).div(12), t.mul(0.35)), float(0.07), float(0.4)).mul(isTail.add(step(id, 1.5).mul(step(0.5, id))));
  const albedo = mix(root, outer, smoothstep(0.1, 0.7, t)).mul(float(1).sub(dark)).mul(float(1).sub(spotted.mul(0.8)))
    .mul(mix(float(0.8), float(1.25), ray)).mul(mx_noise_float(vec2(u.mul(40), t.mul(18))).mul(0.2).add(1));

  const material = new MeshStandardNodeMaterial({ side: 2, transparent: true });
  material.colorNode = albedo;
  material.roughnessNode = float(0.42);
  const ridged = normalize(normal.add(normalize(world.dFdx()).mul(fract(across).sub(0.5).mul(ray).mul(0.5))));
  material.normalNode = inView(ridged.mul(faceDirection));
  const V = normalize(cameraPosition.sub(world));
  const through = pow(saturate(dot(V.negate(), sunWorld)), float(3)).mul(2.2).add(0.3);
  const glow = vec3(sunColor.r, sunColor.g, sunColor.b).mul(albedo).mul(through).mul(float(1).sub(ray.mul(0.6))).mul(float(1).sub(fleshy.mul(0.7)));
  material.emissiveNode = glow.add(rimAndBounce(normal.mul(faceDirection), albedo, sunColor, float(0.15)).mul(0.25)).mul(smoothstep(0.04, 0.35, abs(dot(normal, V))));
  const sheer = mix(mix(float(0.92), float(0.42), smoothstep(0.1, 0.85, t)), float(0.93), ray.mul(float(1).sub(t.mul(0.35))).max(fleshy));
  // Faded edge-on, because a thin sheet would show as a pale stroke.
  const broad = smoothstep(0.04, 0.35, abs(dot(normal, V)));
  material.opacityNode = sheer.mul(step(t, edge)).mul(broad.mul(0.85).add(0.15));
  material.alphaTest = 0.05;
  material.forceSinglePass = true;
  return material;
}
