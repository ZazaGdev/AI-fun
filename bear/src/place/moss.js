import { Mesh, Sphere, Vector3 } from 'three/webgpu';
import { attribute, float, max, mix, normalize, positionGeometry, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import { inView, ribbonAt, ribbonGeometry } from '../fur/strands.js';
import { StrandMaterial } from '../fur/light.js';
import { ownSpeed, sunWorld } from '../picture/frame.js';
import { furrowAt, pawPrints } from './ground.js';
import { HALF_WIDTH, PIECE, STRIDE } from './moss-grow.js';
// Inline for the sandboxed frame, see grow.js.
import MossWorker from './moss-worker.js?worker&inline';
import { placeBeside } from './path.js';

export { PIECE, tuftsOn } from './moss-grow.js';

// Grown beside the rest, because on the page's own thread it held the loading for more than a second and a half.
export function growMossAside(things, feet) {
  return new Promise((done, failed) => {
    const worker = new MossWorker();
    worker.onmessage = ({ data }) => {
      worker.terminate();
      done(data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      failed(new Error(`The moss could not be grown (${event.message}): open the console and fix the first error in src/place/moss-grow.js.`));
    };
    worker.postMessage({ things, feet });
  });
}

// One material for all pieces, because each one more is compiled anew.
function mossMaterial() {
  const root = attribute('mRoot', 'vec4');
  const dir = attribute('mDir', 'vec4');
  const look = attribute('mColor', 'vec4');
  const more = attribute('mMore', 'vec4');
  const t = positionGeometry.x;
  const base = root.xyz;
  const lie = look.w;
  let away = vec2(0, 0);
  let pressed = float(0);
  for (const print of pawPrints) {
    const d = base.xz.sub(vec2(print.x, print.y.sub(0.075)));
    const far = d.div(vec2(0.11, 0.14)).length();
    const under = smoothstep(1.3, 0.7, far).mul(print.w);
    pressed = max(pressed, under);
    away = away.add(normalize(d.add(0.0001)).mul(smoothstep(1.7, 1, far).mul(print.w)));
  }
  const torn = furrowAt(base).mul(1.3).min(1);
  pressed = max(pressed, torn);
  const length = root.w;
  const up = dir.xyz;
  const droop = vec3(0, -0.22, 0).mul(float(1).sub(lie));
  const flat = vec3(float(1).sub(pressed.mul(0.4)), float(1).sub(pressed.mul(0.85)), float(1).sub(pressed.mul(0.4)));
  const reach = up.mul(t).add(droop.mul(t.mul(t))).mul(length).mul(flat)
    .add(vec3(away.x, 0, away.y).mul(t).mul(length).mul(0.8));
  const position = base.add(reach);
  const tangent = normalize(up.add(droop.mul(t.mul(2))).mul(flat).add(vec3(away.x, 0, away.y).mul(0.6)));
  const shown = ribbonAt(position, tangent, dir.w);
  const color = look.xyz.mul(mix(float(0.3).add(lie.mul(0.6)), float(1.15), t)).mul(float(1).sub(torn.mul(0.8)));
  const hair = {
    color: varying(color),
    tip: varying(look.xyz.mul(1.3)),
    along: varying(t),
    tangent: varying(inView(tangent)),
    normal: varying(inView(vec3(0, 1, 0))),
    shift: varying(more.x.sub(0.5).mul(0.3)),
    depth: varying(float(0.3).sub(lie.mul(0.22))),
    open: varying(float(0.75).sub(pressed.mul(0.45))),
    gloss: 0.08,
  };
  const material = new StrandMaterial(hair);
  material.positionNode = shown;
  material.normalNode = inView(vec3(0, 1, 0));
  material.colorNode = hair.color;
  material.mrtNode = ownSpeed(shown, shown);
  material.receivedShadowPositionNode = varying(shown.add(sunWorld.mul(0.004)));
  return material;
}

export function createMoss(pieces) {
  const material = mossMaterial();
  return pieces.map(({ from, data }) => {
    const geometry = ribbonGeometry(data, 2, ['mRoot', 'mDir', 'mColor', 'mMore'], STRIDE);
    const middle = placeBeside(from + PIECE / 2, 0);
    geometry.boundingSphere = new Sphere(new Vector3(middle.x, 0, middle.z), PIECE + HALF_WIDTH);
    const mesh = new Mesh(geometry, material);
    Object.assign(mesh, { receiveShadow: true });
    mesh.userData.from = from;
    return mesh;
  });
}
