import { DoubleSide, Matrix4, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, cameraPosition, cross, dot, exp, float, fract, int, length, max, min, mix, mrt, normalize, pmremTexture, positionWorld, pow, reflect, screenCoordinate, screenUV, select, smoothstep, texture, transformNormalToView, uniform, varying, varyingProperty, vec2, vec3, vec4, viewportSharedTexture,
} from 'three/tsl';
import { createPatches } from './patches.js';
import { AMBIENT } from '../picture/sky.js';
import { CHOP_TILE, brokenAt, gridUv, landAt } from './shape.js';

const CLEAR = vec3(0.44, 0.1, 0.08);
const CLEAR_BODY = vec3(0.021, 0.064, 0.061);
const FLOOD_BODY = vec3(0.122, 0.096, 0.067);
const FLOOD_DIM = vec3(52, 60, 72);
const FOAM_CLEAN = vec3(0.52, 0.55, 0.555);
const FOAM_DIRTY = vec3(0.41, 0.35, 0.268);
const FOAM_FRONT = vec3(0.43, 0.32, 0.205);
const AIRY = vec3(0.15, 0.108, 0.068);
// Half the height only, because foam that is not pulled out along its fall lies on the wall like a net, and more looks combed.
const PULLED = 0.5;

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
  const climb = vec2(0.31, 0.83).mul(p.y).mul(land);
  const inTown = landAt(here.x).toVar();
  const base = normalize(bent).toVar();
  // Not on the flat top, because all its points have about one height and a pattern laid up the height becomes a comb there.
  const stands = mix(1, smoothstep(0.96, 0.82, base.y).max(smoothstep(0.85, 0.6, part)), inTown).toVar();
  const upright = shape.wallOf(here, flow.x, jump);
  const wall = { ...upright, share: upright.share.mul(stands).toVar() };
  const rolling = shape.rollOf(jump, tall).mul(inTown).toVar();
  // Laid where the point is drawn and not where it comes from, because the front stretches the water that it pushes forward. How
  // far it was carried is read some metres back, because at the edge new water stands beside dry ground that was carried nowhere.
  const lying = shape.unstretched(here.sub(jump.zw.mul(rolling.mul(2.5))), mix(here, p.xz, inTown));
  // Where the wall turns its side the pattern is pulled out into white hairs, so there it gives way too.
  const squarely = abs(dot(base.xz, jump.zw)).div(max(length(base.xz).mul(length(jump.zw)), 1e-3));
  const aligned = mix(1, smoothstep(0.35, 0.85, squarely), rolling.mul(smoothstep(0.92, 0.7, base.y)));
  const at = { ...lying, wall, trust: mix(lying.trust.max(rolling.mul(0.8)), 1, wall.share).mul(aligned).toVar() };

  let slope = vec2(0);
  sea.textures.forEach((tile, k) => { slope = slope.add(texture(tile, here.div(sea.sizes[k])).yz.mul(calm).mul(k ? 1 : 0.6)); });
  const ripple = texture(sea.textures[1], here.div(4.9).add(0.37)).yz.mul(calm.mul(0.4).add(0.12).add(land.mul(0.13)).add(rough.mul(0.9))).mul(smoothstep(70, 8, away));
  slope = slope.add(ripple).mul(mix(1, smoothstep(0, 0.45, flow.y).mul(0.9).add(0.1), land));
  // A film of a few millimetres is wet ground and not water: drawn as water it mirrors the sky like foil.
  const film = mix(1, smoothstep(0.02, 0.12, flow.y), land).toVar();
  const resting = land.mul(max(smoothstep(1.9, 0.4, speed), smoothstep(1.3, 0.5, flow.y).mul(float(1).sub(fields.w)))).toVar();
  let lifted = vec3(0);
  const chopSlope = (tile, height, shift, wetter = 1) => {
    const standing = shape.upWall(chop, wall, tile).yz.mul(wall.share).mul(height / tile).toVar();
    lifted = lifted.add(vec3(standing.x.mul(wall.turn.oneMinus()), standing.y, standing.x.mul(wall.turn)).mul(inTown).mul(at.trust).mul(wetter));
    return shape.flowing(chop, at, tile, null, shift).yz.mul(wall.share.oneMinus()).mul(height / tile).add(standing.mul(inTown.oneMinus())).mul(at.trust);
  };
  const wild = rough.add(breaking.mul(brokenAt(here).mul(0.3).add(0.05))).toVar();
  slope = slope.add(chopSlope(CHOP_TILE, 1, vec2(0)).mul(wild).mul(0.5));
  slope = slope.add(chopSlope(5.2, 0.34, climb).mul(wild.mul(0.85)));
  slope = slope.add(chopSlope(1.7, 0.075, climb, 1.6).mul(wild.mul(0.5).add(0.05)).mul(smoothstep(60, 6, away)));

  const pulled = { ...at, wall: { ...wall, place: wall.place.mul(vec2(1, mix(1, PULLED, inTown))), side: wall.side.mul(vec2(1, mix(1, PULLED, inTown))) } };
  const lace = shape.along(foam, pulled, 7.5, null, climb).toVar();
  const laceFine = shape.along(foam, at, 2.1, null, climb).toVar();
  const clumps = shape.along(chop, at, 31, null, climb).a.toVar();
  const broken = max(brokenAt(here), land).toVar();
  const tufts = shape.along(chop, at, 8.3, null, climb).r.toVar();
  const lip = smoothstep(0.62, 0.95, part.add(clumps.mul(0.12)));
  const frontFoam = breaking.mul(mix(lip.mul(0.85), mix(0.42, 1, smoothstep(0.2, 0.85, part.add(clumps.mul(0.25)))), broken).max(smoothstep(0.24, 0.03, part.add(tufts.mul(0.12))).mul(mix(smoothstep(0.01, 0.07, part), 1, land)).mul(tufts.mul(0.35).add(0.5))));
  // Only water runs out where a wall or the ground is near behind the surface, so this also finds things that stand in the flood.
  const thickHere = max(0, distanceAt(screenUV).sub(dot(p.sub(cameraPosition), cameraForward))).toVar();
  const touching = smoothstep(0.6, 0.04, thickHere).mul(smoothstep(0.5, 2.6, speed)).mul(smoothstep(0.03, 0.12, flow.y)).mul(smoothstep(120, 40, away));
  const spotted = clumps.mul(0.2).add(tufts.mul(0.17)).toVar();
  const heaped = shape.heapsOf(wall, () => float(0)).mul(stands).toVar();
  const roller = shape.rollerOf(part, heaped).toVar();
  const torn = max(roller.mul(tufts.mul(0.3).add(0.76)), smoothstep(0.34, 0.05, part.add(heaped.mul(0.2)).add(tufts.mul(0.08))).mul(0.8)).max(tufts.mul(0.34).add(clumps.mul(0.3)).add(0.62)).saturate();
  const recent = fields.w.max(rolling).mul(inTown).toVar();
  const foamy = max(fields.x.mul(recent.mul(-0.35).add(1)).mul(0.66).mul(rolling.oneMinus()), mix(frontFoam, torn, rolling)).min(0.9).toVar();
  const whole = max(mix(foamy.add(spotted.mul(foamy)), min(foamy, mix(0.5, 0.6, rolling)).add(spotted.mul(1.35).mul(foamy.mul(1.3).min(1))), land), touching.mul(0.56).add(touching.mul(spotted))).saturate().toVar();
  const holes = float(1).sub(land).mul(smoothstep(12, 60, away)).mul(breaking).toVar();
  const heaps = clumps.mul(0.45).add(tufts.mul(0.55)).add(shape.along(chop, at, 3.1, null, climb).a.mul(0.35)).toVar();
  const seam = smoothstep(0.09, 0, clumps.add(tufts.mul(0.35)).abs()).mul(resting).mul(smoothstep(0.1, 0.3, flow.y));
  const amount = whole.mul(mix(1, smoothstep(-0.55, 0.35, heaps), holes.mul(0.8))).max(seam.mul(0.42)).toVar();
  const close = smoothstep(45, 4, away).mul(0.42).toVar();
  const pattern = mix(spotted.add(0.5), mix(lace.x, laceFine.x, close), at.trust.mul(0.8).add(0.2)).toVar();
  const line = float(1).sub(amount).mul(0.86).add(0.05);
  const cover = smoothstep(line.sub(rolling.mul(0.08).add(0.04)), line.add(rolling.mul(0.16).add(0.14)), pattern).mul(smoothstep(0.015, 0.12, amount)).toVar();
  const grain = shape.along(foam, at, 0.62, null, climb).y.toVar();
  slope = slope.add(lace.zw.mul(0.03 / 7.5).add(laceFine.zw.mul(0.016 / 2.1)).mul(cover).mul(at.trust).mul(smoothstep(45, 5, away)).mul(2));

  // Silt scatters the light below the surface, so muddy chop looks soft and dull where clear water would glitter.
  const silty = mud.mul(smoothstep(0.1, 0.45, rough.add(land.mul(0.12)))).toVar();
  slope = slope.mul(silty.mul(-0.22).add(1));
  // Light scatters inside foam and fills its hollows, so foam takes much less of the bumps than bare water.
  const tilted = normalize(base.add(vec3(0, cover.mul(rolling.mul(-0.4).add(0.5)), 0)).add(lifted.mul(cover.mul(0.06).add(0.26))).sub(vec3(slope.x, 0, slope.y).mul(max(0.25, base.y.abs())).mul(float(1).sub(cover.mul(0.55))))).toVar();
  const normal = normalize(tilted.add(eye.mul(max(0, float(0.04).sub(dot(tilted, eye))).mul(1.02)))).toVar();

  const shine = mix(float(0.045), 0.3, rough.mul(1.9).add(mud.mul(0.1)).saturate()).add(smoothstep(20, 900, away).mul(0.17)).add(silty.mul(0.24)).toVar();
  const roughness = mix(shine, mix(0.85, 0.52, rolling), cover).toVar();

  const speckle = mix(0.5, grain, smoothstep(60, 8, away));
  const hollow = mix(rolling.mul(-0.16).add(0.66), rolling.mul(0.1).add(1.05), smoothstep(0.15, 0.85, pattern.mul(0.55).add(laceFine.y.mul(0.2)).add(speckle.mul(0.35)))).mul(mix(1, smoothstep(-0.8, 0.6, heaps).mul(0.62).add(0.38), holes)).toVar();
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

    const fresnel = pow(float(1).sub(cosine), 5).mul(0.98).add(0.02).mul(float(1).sub(roughness.mul(0.7))).mul(silty.mul(mix(-0.5, 0, rolling)).add(1)).add(rolling.mul(0.012)).min(mix(1, 0.45, rolling)).toVar();
    const bounce = reflect(eye.negate(), normal).toVar();
    bounce.y.assign(bounce.y.abs().max(0.02));
    bounce.assign(normalize(bounce));
    const mirrored = pmremTexture(environment, bounce, roughness).toVar();
    If(roughness.lessThan(0.5).and(away.lessThan(420)).and(fresnel.greaterThan(0.03)), () => {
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

    const around = pmremTexture(environment, normalize(mix(normal, vec3(0, 1, 0), silty.mul(0.6))), float(1)).mul(AMBIENT).toVar();
    const body = mix(CLEAR_BODY, FLOOD_BODY.mul(mix(mix(0.6, 0.5, resting), 1.2, clumps.mul(0.42).add(tufts.mul(0.2)).add(0.5).saturate())), mud).toVar();
    body.assign(mix(body, AIRY.mul(tufts.mul(0.3).add(heaped.mul(0.35)).add(laceFine.x.mul(0.5)).add(0.7)), rolling.mul(0.75)));
    const froth = mix(mix(FOAM_CLEAN, FOAM_DIRTY, mud.mul(0.85)), FOAM_FRONT, rolling.max(recent.mul(0.6))).mul(hollow);
    const covered = cover.mul(edge).toVar();
    const albedo = mix(body.mul(float(1).sub(passing)), froth, covered);
    const toSun = max(0, dot(eye.negate(), sky.sunNode)).pow(2);
    const thin = breaking.mul(smoothstep(0.35, 0.95, part)).mul(1.6).mul(float(1).sub(mud)).add(calm.mul(0.12).mul(float(1).sub(base.y).mul(6).saturate()));
    const glow = vec3(0.05, 0.34, 0.26).mul(toSun.mul(0.75).add(0.25).mul(thin)).mul(float(1).sub(covered)).mul(sky.sunLight * 0.12);
    // Silt sends light from the whole sky back out from below the surface, so muddy water in the shade is dull brown and never black.
    const murky = around.mul(body).mul(vec3(1.18, 1, 0.76)).mul(mud.mul(silty.mul(0.8).add(0.7))).mul(float(1).sub(passing)).mul(float(1).sub(covered));
    const light = murky.add(ground.mul(passing).mul(float(1).sub(covered)).mul(float(1).sub(fresnel.mul(edge))))
      .add(mirrored.mul(fresnel).mul(edge).mul(float(1).sub(covered.mul(mix(0.85, 0.6, rolling))))).add(around.mul(albedo)).add(glow)
      .add(froth.mul(covered).mul(sky.sunLight / Math.PI * 0.42).mul(dot(normal, sky.sunNode).mul(0.5).add(0.5)).mul(smoothstep(85, 55, p.x).mul(0.8).add(0.12)));
    // By hand, because no light here knows that the heaps shade each other and that the foot sees only the street.
    const under = smoothstep(0.22, 0.5, part.add(heaped.mul(0.55))).mul(roller.oneMinus());
    const shaded = smoothstep(-0.7, 0.3, heaped).mul(0.3).add(0.7).mul(smoothstep(-0.1, 0.8, part).mul(0.3).add(0.7)).mul(under.mul(-0.12).add(1));
    return light.mul(mix(1, shaded, rolling));
  });
  const albedoOut = Fn(() => {
    const behind = distanceAt(screenUV);
    const ahead = dot(p.sub(cameraPosition), cameraForward);
    const thick = min(max(0, behind.sub(ahead)), flow.y.max(0).mul(1.52).add(0.02));
    const extinction = extinctionOf();
    const body = mix(CLEAR_BODY, FLOOD_BODY, mud).mul(float(1).sub(exp(extinction.mul(thick).negate())));
    return mix(body, mix(FOAM_CLEAN, FOAM_DIRTY, mud.mul(0.85)).mul(hollow), cover.mul(smoothstep(0.005, 0.09, thick)));
  });

  material.colorNode = albedoOut();
  material.emissiveNode = lit();
  material.roughnessNode = max(roughness, 0.09);
  material.metalnessNode = float(0);
  material.opacityNode = film;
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

