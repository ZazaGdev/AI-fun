import { STEP } from '../event/script.js';

const RHO = 1000;
const DRAG = 1.1;
const LIMIT = 0.95;
// Leaves fold together in fast water, so from this speed in m/s on their drag grows with the speed and no longer with its square.
const FOLD = 5;

const DAMPING = 0.3;
const LOOSENS = { pace: 0.42, soft: 0.35 };

/**
 * What a plant is made of, in SI units and radians. `stiff` is the stiffness of its wood, `root` says how far the stem bends before the
 * root gives way, how far the root can tilt, and from which tilt on the plant is torn out (`tears`, none if left away).
 * `carries` is how many times its own weight has to be moved: wet leaves, the water caught between them and the rubbish that
 * hangs on the stem. By the weight of its wood alone a palm was over in a third of a second, like a cut-out of paper.
 */
export function createPlant({ tall, radius, mass, carries, stiff, crown, root }) {
  const holds = (stiff * radius ** 4) / tall;
  return { tall, radius, holds, inertia: (carries * mass * tall * tall) / 3, crown, root };
}

export const createBend = () => ({
  stem: [0, 0], stemPace: [0, 0], root: [0, 0], rootPace: [0, 0], crown: [0, 0], crownPace: [0, 0], still: true, torn: false,
});

const size = ([a, b]) => Math.hypot(a, b);

export const leanOf = ({ stem, root, crown }) => Math.hypot(stem[0] + root[0] + crown[0], stem[1] + root[1] + crown[1]);

function rest(bend) {
  const { stem, stemPace, rootPace, crown, crownPace } = bend;
  if (Math.max(size(stem), size(stemPace), size(rootPace), size(crown), size(crownPace)) > 2e-4) return;
  for (const one of [stem, stemPace, rootPace, crown, crownPace]) one.fill(0);
  bend.still = true;
}

export function stepBend(bend, plant, flow, free = false) {
  const { tall, radius, holds, inertia, crown: leaves, root: roots } = plant;
  if (bend.still && !flow) return bend;
  bend.still = false;
  const { stem, stemPace, root, rootPace, crown, crownPace } = bend;
  const lean = size([stem[0] + root[0], stem[1] + root[1]]);
  const upright = Math.max(0.25, Math.cos(lean * 0.8));
  const wet = flow ? Math.min(tall, Math.max(0, flow.depth) / upright) : 0;
  const under = Math.min(1, Math.max(0, (wet - leaves.from) / (tall - leaves.from)));
  const parts = [[2 * radius * wet, wet / 2], [leaves.wide * (tall - leaves.from) * leaves.closed * under, leaves.from + ((tall - leaves.from) * under) / 2, true]];
  const bent = size(stem);
  const spring = holds * (1 + (bent / LIMIT) ** 4 * 4);
  const damping = 2 * DAMPING * Math.sqrt(holds * inertia);
  const speed = flow ? [flow.u, flow.w] : [0, 0];
  const before = [stemPace[0] + rootPace[0], stemPace[1] + rootPace[1]];
  let [grip, moved] = [0, 0];
  for (const [area, arm, folds] of parts) {
    const pace = Math.hypot(speed[0] - before[0] * arm, speed[1] - before[1] * arm);
    const force = (0.5 * RHO * DRAG * area * pace * upright) / (folds ? 1 + pace / FOLD : 1);
    grip += force * arm;
    moved += force * arm * arm;
  }
  const over = free ? 0 : Math.min(1.6, Math.max(0, (spring * bent) / (holds * roots.gives) - 1));
  const loose = over * LOOSENS.pace * (size(root) < roots.most ? 1 : 0);
  const swing = leaves.swing;
  // Long leaves hang far below the top, so the current has hold of them while the top of a leaning palm is still in the air.
  const dipped = flow && leaves.hangs ? Math.min(1, Math.max(0, (flow.depth - tall * upright) / leaves.hangs + 1)) : 0;
  const held = Math.max(under, dipped);
  const pulled = Math.min(leaves.most, (0.5 * RHO * DRAG * leaves.closed * held * (speed[0] ** 2 + speed[1] ** 2)) / leaves.holds);
  for (const k of [0, 1]) {
    // The brake of the water is taken at the end of the step, because a light crown in fast water would otherwise swing up without end.
    stemPace[k] = (stemPace[k] + (STEP * (grip * speed[k] - spring * stem[k] - moved * rootPace[k])) / inertia) / (1 + (STEP * (damping + moved)) / inertia);
    rootPace[k] += ((bent ? stem[k] / bent : 0) * loose - rootPace[k]) * (STEP / LOOSENS.soft);
    const jerk = stemPace[k] + rootPace[k] - before[k];
    const goal = pulled * (speed[k] / Math.max(size(speed), 0.1));
    crownPace[k] = (crownPace[k] + STEP * swing * swing * (goal - crown[k]) - jerk * leaves.lags) / (1 + 2 * STEP * swing * (0.16 + 0.5 * held));
    stem[k] += STEP * stemPace[k];
    root[k] += STEP * rootPace[k];
    crown[k] += STEP * crownPace[k];
  }
  if (size(root) >= (roots.tears ?? Infinity)) bend.torn = true;
  if (!flow) rest(bend);
  return bend;
}

const LIMP = { quick: 6.5, most: 1.15, half: 2.2 };

/** Bushes, pots and grass: hardly any weight, so they lie down in a third of a second, but still not from one picture to the next. */
export function stepLimp(bend, { tall }, flow) {
  if (bend.still && !flow) return bend;
  bend.still = false;
  const { stem, stemPace } = bend;
  const push = flow ? (flow.u * flow.u + flow.w * flow.w) * Math.min(1, Math.max(0, flow.depth) / tall) : 0;
  const goal = (LIMP.most * push) / (push + LIMP.half);
  const pace = flow ? Math.max(0.1, Math.hypot(flow.u, flow.w)) : 1;
  const way = flow ? [flow.u / pace, flow.w / pace] : [0, 0];
  for (const k of [0, 1]) {
    stemPace[k] = (stemPace[k] + STEP * LIMP.quick ** 2 * (goal * way[k] - stem[k])) / (1 + 1.7 * STEP * LIMP.quick);
    stem[k] += STEP * stemPace[k];
  }
  if (!flow) rest(bend);
  return bend;
}
