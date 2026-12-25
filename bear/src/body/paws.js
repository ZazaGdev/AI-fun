import { Vector3 } from 'three/webgpu';
import { growRoots, mirroredRoots } from '../fur/roots.js';
import { createFur } from '../fur/strands.js';
import { groundHeight } from '../place/ground-height.js';
import { pawPrints } from '../place/ground.js';
import { SIDES, WRIST, pawAt, reach, recentLandings } from './gait.js';
import { createHorn, createSkin, geometryOf } from './materials.js';
import { buildClaws, buildPaw, mirrored } from './paw-mesh.js';
import { createPose } from './pose-uniforms.js';
import { HAND, poseBones } from './skeleton.js';

export const STRANDS = 150000;

export async function createPaws(say) {
  await say('Loading: shaping the paws');
  const right = buildPaw();
  const meshes = [mirrored(right), right];
  await say('Loading: growing the fur');
  const roots = growRoots(right, STRANDS, 3);
  const other = growRoots(right, STRANDS, 8);
  const coats = [mirroredRoots(other), roots];

  const paws = SIDES.map((side, i) => {
    const pose = createPose();
    const skin = createSkin(geometryOf(meshes[i]), pose);
    const horn = createHorn(geometryOf(buildClaws(side)), pose);
    const fur = createFur(coats[i], pose);
    return { side, pose, skin, horn, fur, state: null };
  });

  const wrist = new Vector3();
  const elbow = new Vector3();
  const shoulder = new Vector3();

  return {
    list: paws,
    meshes: paws.flatMap((p) => [p.skin, p.horn, p.fur.mesh]),
    update(time, offset) {
      const landings = recentLandings(time);
      paws.forEach((paw, i) => {
        const state = pawAt(i, time);
        const arm = reach(i, state.wrist, time);
        paw.pose.keep();
        wrist.fromArray(state.wrist);
        elbow.fromArray(arm.elbow);
        shoulder.fromArray(arm.shoulder);
        for (const v of [wrist, elbow, shoulder]) v.z += offset;
        poseBones(paw.pose.now, paw.side, { ...state, wrist, elbow, shoulder });

        let swing = 0;
        for (const l of landings) if (l.paw === i) swing += Math.exp(-l.ago / 0.13) * Math.sin(l.ago * 31);
        paw.pose.sway.value.set(Math.sin(time * 1.7 + i * 2) * 0.0012, -swing * 0.006, swing * 0.007 + (state.planted ? 0 : 0.004));
        const under = groundHeight(wrist.x, wrist.z - 0.08);
        paw.pose.ground.value = under - 0.004;
        const height = Math.max(0, state.wrist[1] - under - WRIST[1]);
        const weight = state.planted ? Math.min(1, 0.5 + state.since / 0.1) : Math.max(0, 1 - height / 0.07);
        const origin = new Vector3(0, 0.055, 0.01).applyMatrix4(paw.pose.now[HAND]);
        pawPrints[i].value.set(origin.x, origin.z - 0.01, under, weight);
        paw.state = { ...state, at: [wrist.x, wrist.y, wrist.z], elbow: elbow.toArray() };
      });
    },
    shift(dz) {
      for (const paw of paws) paw.pose.shift(dz);
    },
    settle() {
      for (const paw of paws) paw.pose.keep();
    },
    bareOnly(on) {
      for (const paw of paws) paw.fur.mesh.visible = !on;
    },
  };
}
