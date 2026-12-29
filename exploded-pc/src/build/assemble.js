import { Group } from 'three/webgpu';
import { buildBoard } from './board.js';
import { buildCard } from './card.js';
import { buildCase } from './case.js';
import { buildCooler } from './cooler.js';
import { createFans } from './fan.js';
import { createInstances } from './instances.js';
import { PARTS } from './parts.js';
import { buildPower } from './power.js';
import { buildSmall } from './small.js';

export const SCALE = 0.01;

// Every part is built where it stands at home and hung in a group of its own at that home, which is what moves.
export function assemble(materials, screens) {
  const root = new Group();
  root.scale.setScalar(SCALE);
  const groups = new Map();
  const spinners = [];
  const lamps = [];
  const cased = buildCase(materials);
  const { memory, ...small } = buildSmall(materials);
  const { cardFan, ...card } = buildCard(materials);
  const built = { ...cased, ...buildBoard(materials), ...small, ...card, ...buildCooler(materials, screens), ...buildPower(materials) };
  const instances = createInstances();
  const fan = createFans(materials, screens.fan, instances);
  let rear = null;

  for (const part of PARTS) {
    const holder = new Group();
    holder.name = part.id;
    holder.position.set(...part.home);
    root.add(holder);
    groups.set(part.id, holder);

    const inWorld = (object) => {
      const still = new Group();
      still.position.set(-part.home[0], -part.home[1], -part.home[2]);
      holder.add(still.add(object));
    };
    if (built[part.id]) inWorld(built[part.id]);
    else if (part.id.startsWith('memory-')) instances.put(memory, holder);
    else if (part.id.startsWith('card-fan-')) instances.put(cardFan, holder);
    else if (part.fan) {
      // A fan's picture is upright seen from where its face points: the floor ones are read from the glass side.
      const screenUp = part.fan.normal.endsWith('y') ? [0, 0, -1] : [0, 1, 0];
      if (part.parent === 'rear-fan') {
        if (!rear) {
          rear = fan(part.fan, screenUp, { shared: false });
          lamps.push(rear.light);
        }
        const layer = part.id.replace('rear-fan-', '');
        const piece = { frame: [rear.frame], blades: [rear.rotor], screen: [rear.screen], ring: [rear.ring, rear.light] }[layer];
        holder.add(...piece);
        if (layer === 'blades') spinners.push({ id: part.id, spinner: rear.spinner });
      } else {
        const one = fan(part.fan, screenUp, { shared: true });
        holder.add(...one.parts, one.light);
        lamps.push(one.light);
        spinners.push({ id: part.id, spinner: one.spinner });
      }
    } else if (part.boxes.length) throw new Error(`Nothing builds "${part.id}": return a group under that id from one of the files in src/build.`);
  }
  instances.build(root);
  instances.sync(root);
  return { root, groups, spinners, lamps, instances, bend: built.hoses.userData.bend, draw: built.cables.userData.draw };
}
