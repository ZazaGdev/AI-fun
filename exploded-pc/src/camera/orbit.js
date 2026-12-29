import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Box3, Vector3 } from 'three/webgpu';
import { boxesAt, layout } from '../motion/apart.js';

const ROOM = 0.35;
// The furthest a part ever gets from the middle, so that the point looked at cannot be dragged off into the dark.
const REACH = new Box3(new Vector3(-7, -9, -6), new Vector3(8, 9, 11));

export function createOrbit(camera, canvas) {
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 2.5;
  controls.maxDistance = 90;

  let at = -1;
  let tall = null;
  let solid = [];
  const way = new Vector3();
  const inside = (share) => {
    if (share !== at || tall !== layout.tall) {
      at = share;
      tall = layout.tall;
      solid = boxesAt(share).flatMap(({ boxes }) => boxes).map(([a, b, c, d, e, f]) => new Box3(new Vector3(a, b, c), new Vector3(d, e, f)).expandByScalar(ROOM * 100));
    }
    const eye = camera.position.clone().multiplyScalar(100);
    return solid.some((box) => box.containsPoint(eye));
  };

  return {
    controls,
    update(share) {
      controls.update();
      controls.target.clamp(REACH.min, REACH.max);
      // Out along the line of sight until the eye is clear of every part.
      for (let n = 0; n < 40 && inside(share); n++) camera.position.add(way.copy(camera.position).sub(controls.target).setLength(0.25));
    },
  };
}
