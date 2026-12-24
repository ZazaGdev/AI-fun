import { DoubleSide, Matrix4, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, cameraPosition, cross, dot, exp, float, fract, int, length, mat4, max, min, mix, mrt, normalize, pmremTexture, positionWorld, pow, reflect, screenCoordinate, screenUV, select, smoothstep, specularColor, specularColorBlended, specularF90, texture, transformNormalToView, uniform, varying, varyingProperty, vec2, vec3, vec4, viewportSharedTexture,
} from 'three/tsl';
import { createPatches } from './patches.js';
import { AMBIENT } from '../picture/sky.js';
import { bayLook } from './bay.js';
import { floodLook } from './flood.js';
import { brokenAt, gridUv, landAt, tracked, unevenAt } from './shape.js';

const CLEAR = vec3(0.44, 0.1, 0.08);
const FLOOD_DIM = vec3(52, 60, 72);

export function createWaterSurface({ shape, dress, chop, foam, sea, sky, environment, depthBefore, camera }) {
  const patches = createPatches();
  const material = new MeshStandardNodeMaterial({ transparent: true, side: DoubleSide });
  material.depthWrite = true;
  // One pass gives the same picture as back and front apart, because the water writes its depth, and saves half of its vertices.
  material.forceSinglePass = true;
  material.envNode = vec3(0);
  const near = uniform(camera.near);
  const far = uniform(camera.far);
  const view = uniform(new Matrix4());
  const viewBefore = uniform(new Matrix4());
  const passed = uniform(0);
  const distanceAt = (uv) => near.mul(far).div(near.add(depthBefore.sample(uv).r.mul(far.sub(near))));

  const { xz, cell } = patches;
  const here = varying(xz, 'vWaterPlace');
  const bent = varyingProperty('vec3', 'vWaterNormal');
  const frontPace = varying(shape.paceOf(xz), 'vWaterFrontPace');
  const cameraForward = uniform(camera.getWorldDirection(camera.position.clone()));
  const placed = Fn(() => {
    // Wider on the front, because it passes a cell of the solver in less than two steps and close readings made its light pulse.
    const e = max(cell, mix(0.16, mix(0.9, 0.4, smoothstep(30, 46, xz.x)), smoothstep(0.08, 0.4, length(texture(dress.jump, gridUv(xz), 0).zw)))).toVar();
    const p = shape.surface(xz, cell).toVar();
    const px = shape.surface(xz.add(vec2(e, 0)), cell);
    const pz = shape.surface(xz.add(vec2(0, e)), cell);
    bent.assign(normalize(cross(pz.sub(p), px.sub(p))));
    const wet = shape.level(xz).x.greaterThan(-15);
    return select(wet, p, vec3(xz.x, -400, xz.y));
  })();
  material.positionNode = placed;

  const p = positionWorld;
  const uv = gridUv(here);
  const flow = shape.level(here).toVar();
  const fields = texture(dress.fields, uv, 0).toVar();
  const jump = texture(dress.jump, uv, 0).toVar();
  const land = smoothstep(4, 32, here.x).toVar();
  const toEye = cameraPosition.sub(p).toVar();
  const away = length(toEye).toVar();
  const eye = toEye.div(away).toVar();

  const speed = length(flow.zw).toVar();
  const calm = shape.calmOf(flow.y, fields).toVar();
  const rough = shape.roughOf(flow, fields).toVar();
  const stirred = smoothstep(-150, -30, here.x).mul(0.045);
  const mud = max(max(smoothstep(0.03, 0.75, fields.y), land), stirred).toVar();
  const tall = max(0, jump.y.sub(jump.x)).toVar();
  const breaking = smoothstep(0.08, 0.7, length(jump.zw)).mul(smoothstep(0.1, 0.8, tall)).toVar();
  const part = flow.x.sub(jump.x).div(max(tall, 0.25)).saturate().toVar();
  const inTown = landAt(here.x).toVar();
  const base = normalize(bent).toVar();
  // Not on the flat top, because all its points have about one height and a pattern laid up the height becomes a comb there.
  const stands = mix(1, smoothstep(0.96, 0.82, base.y).max(smoothstep(0.85, 0.6, part)), inTown).toVar();
  const rolling = shape.rollOf(jump, tall).mul(inTown).toVar();
  const wild = rough.add(breaking.mul(brokenAt(here).mul(0.3).add(0.05))).toVar();
  // A film of a few millimetres is wet ground and not water: drawn as water it mirrors the sky like foil.
  const film = mix(1, smoothstep(0.02, 0.12, flow.y), land).toVar();
  const resting = land.mul(max(smoothstep(1.9, 0.4, speed), smoothstep(1.3, 0.5, flow.y).mul(float(1).sub(fields.w)))).toVar();
  // Only water runs out where a wall or the ground is near behind the surface, so this also finds things that stand in the flood.
  const thickHere = max(0, distanceAt(screenUV).sub(dot(p.sub(cameraPosition), cameraForward))).toVar();
  const touching = smoothstep(0.6, 0.04, thickHere).mul(smoothstep(0.5, 2.6, speed)).mul(smoothstep(0.03, 0.12, flow.y)).mul(smoothstep(120, 40, away)).toVar();

  const look = Fn(() => {
    const upright = shape.wallOf(here, flow.x, jump);
    const wall = { ...upright, place: tracked(upright.place), side: tracked(upright.side), share: upright.share.mul(stands).toVar() };
    // Longer than the height at the foot and at the top, because the front runs out flat there and a pattern laid up the bare height is
    // pulled into fur.
    const run = vec2(0, smoothstep(0.55, 1, part).mul(2.8).sub(smoothstep(0.26, 0, part).mul(1.7)).mul(rolling)).toVar();
    const skin = { ...upright, place: tracked(upright.place.add(run)), side: tracked(upright.side.add(run)) };
    // Laid where the point is drawn and not where it comes from, because the front stretches the water that it pushes forward. How
    // far it was carried is read some metres back, because at the edge new water stands beside dry ground that was carried nowhere.
    const lying = shape.unstretched(here.sub(jump.zw.mul(rolling.mul(2.5))), mix(here, p.xz, inTown));
    const at = { a: tracked(lying.a), b: tracked(lying.b), share: lying.share, wall, trust: mix(lying.trust, 1, wall.share).toVar() };
    const spot = tracked(here);
    const tumbles = texture(dress.tumbling, uv, 0).x.toVar();
    const shared = { jump, tumbles, skin, shape, chop, foam, sea, at, wall, flow, fields, speed, away, part, base, touching };
    const parts = [0, 1, 2, 3].map(() => vec4(0).toVar());
    // By the mud before the beach, because by the place alone the brown water there stayed light and matt like sand. Deep or full of
    // mud, because the calm bay has muddy patches too, and not where a wave breaks, because the wave of the bay has a look of its own.
    const brown = smoothstep(0.37, 0.48, fields.y.add(unevenAt(here).mul(0.03))).mul(max(smoothstep(2, 3, flow.y), smoothstep(0.88, 0.97, fields.y))).mul(breaking.oneMinus());
    // Both only in a narrow band, so that the sea and the town each pay for their own water alone.
    const inland = max(smoothstep(3, 22, here.x.add(unevenAt(here).mul(6))).mul(smoothstep(4, 12, here.x)), brown).toVar();
    const add = ({ tilted, cover, froth, body, plain, rough: shine, shade, silty }, share) => {
      [vec4(tilted, cover), vec4(froth, shade), vec4(body, shine), vec4(plain, silty)].forEach((value, k) => parts[k].addAssign(value.mul(share)));
    };
    If(inland.lessThan(1), () => add(bayLook({ ...shared, here: spot, height: p.y, rough, calm, breaking, wild, mud, land }), inland.oneMinus()));
    If(inland.greaterThan(0), () => add(floodLook({ ...shared, rolling }), inland));
    return mat4(...parts);
  })().toVar();
  const [shape0, froth4, body4, plain4] = [0, 1, 2, 3].map((k) => look.element(k));
  const cover = shape0.w;
  const [froth, shade] = [froth4.xyz, froth4.w];
  const silty = plain4.w;
  const tilted = normalize(shape0.xyz).toVar();
  const normal = normalize(tilted.add(eye.mul(max(0, float(0.04).sub(dot(tilted, eye))).mul(1.02)))).toVar();
  const roughness = mix(body4.w, 0.7, cover).toVar();
  const extinctionOf = () => mix(CLEAR, FLOOD_DIM.mul(mix(1, 0.35, resting)), mud).add(fields.z.mul(1.2));

  const lit = Fn(() => {
    const cosine = max(0.03, dot(eye, normal)).toVar();
    const behind = distanceAt(screenUV);
    const ahead = dot(p.sub(cameraPosition), cameraForward).toVar();
    const thick = max(0, behind.sub(ahead)).mul(away.div(ahead)).toVar();
    const shift = transformNormalToView(normal).xy.mul(vec2(0.045, -0.045)).mul(min(1, thick)).mul(min(1, float(6).div(away)));
    const bentUv = screenUV.add(shift).clamp(0.001, 0.999).toVar();
    const thickBent = distanceAt(bentUv).sub(ahead).toVar();
    const readUv = select(thickBent.greaterThan(0), bentUv, screenUV);
    const through = max(0, select(thickBent.greaterThan(0), thickBent, thick)).toVar();
    // Water bends the view down, so the way through it is never longer than 1.5 times its depth: a flat look over a pool stays clear.
    through.assign(min(through, flow.y.max(0).mul(1.52).add(0.02)));
    const extinction = extinctionOf();
    const passing = exp(extinction.mul(through).negate()).toVar();
    const edge = smoothstep(0.005, 0.09, thick).toVar();
    const ground = viewportSharedTexture(readUv).rgb;

    const fresnel = pow(float(1).sub(cosine), 5).mul(0.98).add(0.02).mul(float(1).sub(roughness.mul(0.7))).mul(silty.mul(mix(-0.5, 0, inTown)).add(1)).add(rolling.mul(0.012)).min(mix(1, 0.3, rolling)).toVar();
    const bounce = reflect(eye.negate(), normal).toVar();
    bounce.y.assign(bounce.y.abs().max(0.02));
    bounce.assign(normalize(bounce));
    const mirrored = pmremTexture(environment, bounce, roughness).toVar();
    If(roughness.lessThan(0.5).and(rolling.lessThan(0.3)).and(away.lessThan(420)).and(fresnel.greaterThan(0.03)), () => {
      const jitter = fract(fract(screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715))).mul(52.9829189));
      const reach = float(0.35).mul(jitter.add(0.6)).mul(away.mul(0.06).add(1)).toVar();
      Loop({ start: int(0), end: int(15), type: 'int' }, () => {
        const q = p.add(bounce.mul(reach)).toVar();
        const clip = view.mul(vec4(q, 1)).toVar();
        const spot = clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5).toVar();
        If(clip.w.lessThan(0.1).or(spot.x.lessThan(0)).or(spot.x.greaterThan(1)).or(spot.y.lessThan(0)).or(spot.y.greaterThan(1)), () => { Break(); });
        const found = distanceAt(spot);
        const deep = clip.w.sub(found);
        If(deep.greaterThan(0.05).and(deep.lessThan(reach.mul(0.45).add(1))), () => {
          const margin = smoothstep(0, 0.08, min(min(spot.x, float(1).sub(spot.x)), min(spot.y, float(1).sub(spot.y))));
          mirrored.assign(mix(mirrored, viewportSharedTexture(spot).rgb, margin));
          Break();
        });
        reach.mulAssign(1.42);
      });
    });

    // Limited, because the sun has a light of its own, and a second one out of the picture of the sky left white blots on every wave.
    mirrored.assign(mix(mirrored, mirrored.min(sky.haze.mul(1.7)), inTown));
    const around = pmremTexture(environment, normalize(mix(normal, vec3(0, 1, 0), silty.mul(0.6))), float(1)).mul(AMBIENT).toVar();
    const body = body4.xyz;
    const covered = cover.mul(edge).toVar();
    const albedo = mix(body.mul(float(1).sub(passing)), froth, covered);
    const toSun = max(0, dot(eye.negate(), sky.sunNode)).pow(2);
    const thin = breaking.mul(smoothstep(0.35, 0.95, part)).mul(1.6).mul(float(1).sub(mud)).add(calm.mul(0.12).mul(float(1).sub(base.y).mul(6).saturate()));
    const glow = vec3(0.05, 0.34, 0.26).mul(toSun.mul(0.75).add(0.25).mul(thin)).mul(float(1).sub(covered)).mul(sky.sunLight * 0.12);
    // Silt sends light from the whole sky back out from below the surface, so muddy water in the shade is dull brown and never black.
    const murky = around.mul(body).mul(vec3(1.18, 1, 0.76)).mul(mud.mul(silty.mul(0.8).add(0.7))).mul(float(1).sub(passing)).mul(float(1).sub(covered));
    const light = murky.add(ground.mul(passing).mul(float(1).sub(covered)).mul(float(1).sub(fresnel.mul(edge))))
      .add(mirrored.mul(fresnel).mul(edge).mul(float(1).sub(covered.mul(0.85)))).add(around.mul(albedo)).add(glow)
      .add(froth.mul(covered).mul(sky.sunLight / Math.PI * 0.42).mul(dot(normal, sky.sunNode).mul(0.5).add(0.5)).mul(smoothstep(85, 55, p.x).mul(0.8).add(0.12)));
    return light.mul(shade);
  });
  const albedoOut = Fn(() => {
    const behind = distanceAt(screenUV);
    const ahead = dot(p.sub(cameraPosition), cameraForward);
    const thick = min(max(0, behind.sub(ahead)), flow.y.max(0).mul(1.52).add(0.02));
    const extinction = extinctionOf();
    const body = plain4.xyz.mul(float(1).sub(exp(extinction.mul(thick).negate())));
    return mix(body, froth, cover.mul(smoothstep(0.005, 0.09, thick)));
  });

  material.colorNode = albedoOut();
  material.emissiveNode = lit();
  material.roughnessNode = max(roughness, inTown.mul(0.1).add(0.09));
  material.metalnessNode = float(0);
  material.opacityNode = film;
  // Water throws back 2 % of the sun and not the 4 % of paint and stone, which made white blots of the light on brown waves.
  material.setupSpecular = () => {
    const back = vec3(mix(0.04, 0.018, inTown));
    specularColor.assign(back);
    specularColorBlended.assign(back);
    specularF90.assign(1);
  };
  material.normalNode = transformNormalToView(normal);

  // The smoothing over pictures follows this speed: on the front it is that of the wave and not of the water it runs through.
  const onFront = smoothstep(0.08, 0.4, length(jump.zw)).mul(smoothstep(0.5, 1.5, tall));
  const drift = mix(vec3(flow.z, 0, flow.w), vec3(frontPace.x, 0, frontPace.y), onFront).mul(passed).mul(smoothstep(0.05, 0.3, wild));
  const clipNow = view.mul(vec4(p, 1));
  const clipBefore = viewBefore.mul(vec4(p.sub(drift), 1));
  material.mrtNode = mrt({ velocity: clipNow.xy.div(clipNow.w).sub(clipBefore.xy.div(clipBefore.w)) });

  const mesh = new Mesh(patches.geometry, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  const matrix = new Matrix4();
  let last = null;
  return {
    mesh, view, viewBefore,
    update(time) {
      patches.update(camera);
      camera.getWorldDirection(cameraForward.value);
      viewBefore.value.copy(view.value);
      view.value.copy(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      passed.value = last === null ? 0 : Math.max(0, Math.min(0.1, time - last));
      last = time;
    },
  };
}
