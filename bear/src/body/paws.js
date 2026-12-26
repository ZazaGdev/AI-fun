import { Vector3 } from 'three/webgpu';
import { createFur } from '../fur/strands.js';
import { groundHeight } from '../place/ground-height.js';
import { pawPrints } from '../place/ground.js';
import { SIDES, WRIST, recentLandings } from './gait.js';
import { createHorn, createSkin, geometryOf } from './materials.js';
import { growPaws } from './grow.js';
import { buildClaws, mirrored } from './paw-mesh.js';
import { createPose } from './pose-uniforms.js';
import { HAND, poseBones } from './skeleton.js';

export const STRANDS = 150000;

export async function createPaws(say, growing = growPaws(STRANDS)) {
  await say('Loading: growing the paws');
  const { mesh: right, coats } = await growing;
  const meshes = [mirrored(right), right];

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
    meshes: paws.flatMap((p) => [p.skin, p.horn, p.fur.mesh, p.fur.beads]),
    wet(amount) {
      for (const paw of paws) {
        paw.pose.wet.value = amount;
        paw.fur.beads.visible = amount > 0.05;
      }
    },
    // `states` as pawAt gives them, with elbow and shoulder; walkTime is null while the bear is not walking.
    update(states, walkTime, clock, way) {
      const landings = walkTime === null ? [] : recentLandings(walkTime, 0.8, way);
      paws.forEach((paw, i) => {
        const state = states[i];
        paw.pose.keep();
        wrist.fromArray(state.wrist);
        elbow.fromArray(state.elbow);
        shoulder.fromArray(state.shoulder);
        poseBones(paw.pose.now, paw.side, { ...state, wrist, elbow, shoulder });

        let swing = 0;
        for (const l of landings) if (l.paw === i) swing += Math.exp(-l.ago / 0.13) * Math.sin(l.ago * 31);
        paw.pose.sway.value.set(Math.sin(clock * 1.7 + i * 2) * 0.0012, -swing * 0.006, swing * 0.007 + (state.planted ? 0 : 0.004));
        const turn = state.turn ?? 0;
        const under = groundHeight(wrist.x, wrist.z - 0.08 * Math.cos(turn));
        paw.pose.ground.value = under - 0.004;
        const height = Math.max(0, state.wrist[1] - under - WRIST[1]);
        const weight = state.planted ? Math.min(1, 0.5 + state.since / 0.1) : Math.max(0, 1 - height / 0.07);
        const origin = new Vector3(0, 0.055, 0.01).applyMatrix4(paw.pose.now[HAND]);
        // The print lies where the paw points: beside the wrist for one turned far inwards, up the path on the way home.
        const turned = state.roll ? state.yaw : turn;
        pawPrints[i].value.set(origin.x - Math.sin(turned) * 0.09, origin.z - 0.01 + (1 - Math.cos(turned)) * 0.09, under, weight);
        paw.state = { ...state, at: [wrist.x, wrist.y, wrist.z] };
      });
    },
    settle() {
      for (const paw of paws) paw.pose.keep();
    },
    bareOnly(on) {
      for (const paw of paws) paw.fur.mesh.visible = !on;
    },
  };
}
