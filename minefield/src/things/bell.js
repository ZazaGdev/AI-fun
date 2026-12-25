import { BufferAttribute, CylinderGeometry, LatheGeometry, Mesh, MeshStandardNodeMaterial, SphereGeometry, TorusGeometry, Vector2, Vector4 } from 'three/webgpu';
import { attribute, cameraViewMatrix, cos, float, mix, mx_noise_float, normalize, positionGeometry, sin, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { marked } from '../picture/frame.js';
import { BELL } from './board-place.js';

export const SWINGS = 1.6;

export function swingAt(since, late = false) {
  const t = since - (late ? 0.09 : 0);
  if (!(t > 0) || t >= SWINGS) return 0;
  return (late ? 0.62 : 0.42) * Math.exp(-t / 0.42) * Math.sin((2 * Math.PI * t) / 0.52) * Math.min(1, (SWINGS - t) * 3);
}

const BELL_PART = 0;
const CLAPPER = 1;
const CORD = 2;
const PIN = 3;

function part(geometry, kind) {
  geometry.deleteAttribute('uv');
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.setAttribute('aPart', new BufferAttribute(new Float32Array(flat.attributes.position.count).fill(kind), 1));
  return flat;
}

function shell() {
  // Down the inside, round the lip and up the outside, so that both faces look away from the bronze.
  const profile = [
    [0, -0.05], [0.03, -0.055], [0.049, -0.085], [0.058, -0.135], [0.074, -0.18], [0.084, -0.198], [0.093, -0.2],
    [0.097, -0.192], [0.092, -0.183], [0.083, -0.175], [0.084, -0.17], [0.077, -0.166], [0.066, -0.14], [0.06, -0.11],
    [0.059, -0.084], [0.062, -0.08], [0.057, -0.076], [0.055, -0.058], [0.047, -0.042], [0.032, -0.034], [0.012, -0.031], [0, -0.031],
  ].map(([r, y]) => new Vector2(r, y));
  return new LatheGeometry(profile, 48);
}

function bellGeometry() {
  return mergeGeometries([
    part(shell(), BELL_PART),
    part(new TorusGeometry(0.0155, 0.0055, 10, 20).translate(0, -0.019, 0), BELL_PART),
    part(new CylinderGeometry(0.004, 0.004, 0.05, 8).rotateX(Math.PI / 2), PIN),
    part(new CylinderGeometry(0.0035, 0.0035, 0.14, 6).translate(0, -0.12, 0), CLAPPER),
    part(new SphereGeometry(0.0165, 14, 10).translate(0, -0.195, 0), CLAPPER),
    part(new CylinderGeometry(0.0052, 0.0052, 0.115, 8, 8).translate(0, -0.265, 0), CORD),
    part(new SphereGeometry(0.013, 12, 10).scale(1, 1.25, 1).translate(0, -0.318, 0), CORD),
    part(new CylinderGeometry(0.005, 0.0105, 0.032, 9).translate(0, -0.345, 0), CORD),
  ]);
}

export function createBell(scene) {
  const swing = uniform(new Vector4());
  const kind = attribute('aPart', 'float');
  const local = positionGeometry;
  const turned = (v, angle) => vec3(v.x.mul(cos(angle)).sub(v.y.mul(sin(angle))), v.x.mul(sin(angle)).add(v.y.mul(cos(angle))), v.z);
  const hangs = kind.greaterThan(0.5).and(kind.lessThan(2.5));
  const angle = hangs.select(swing.y, swing.x);
  const before = hangs.select(swing.w, swing.z);
  const pivot = vec3(...BELL.pivot);
  const position = turned(local, angle).add(pivot);

  const at = varying(local);
  const which = varying(kind);
  const grains = mx_noise_float(at.mul(310));
  const blotch = mx_noise_float(at.mul(34).add(3)).add(mx_noise_float(at.mul(90)).mul(0.5));
  const groove = smoothstep(0.007, 0.001, at.y.add(0.087).abs()).max(smoothstep(0.009, 0.001, at.y.add(0.161).abs())).max(smoothstep(-0.052, -0.03, at.y));
  const fine = mx_noise_float(at.mul(150).add(21));
  const green = smoothstep(0.3, 0.7, blotch.mul(0.6).add(fine.mul(0.4)).add(groove.mul(0.85)).add(smoothstep(-0.12, -0.19, at.y).mul(-0.15)));
  // Rubbed bright where the rain runs off and hands have been: the lip and the swell above it.
  const rubbed = smoothstep(0.012, 0.0, at.y.add(0.19).abs()).add(smoothstep(0.1, 0.6, mx_noise_float(at.mul(13).add(9))).mul(0.45)).clamp(0, 1);
  let brass = mix(vec3(0.1, 0.056, 0.018), vec3(0.36, 0.225, 0.07), rubbed).mul(grains.mul(0.25).add(1));
  brass = mix(brass, vec3(0.04, 0.024, 0.013), smoothstep(-0.05, 0.5, mx_noise_float(at.mul(48).add(1))).mul(rubbed.oneMinus()));
  // Rain runs off a bell in streaks and leaves the green and the brown drawn out downwards.
  const drawn = smoothstep(0.2, 0.7, mx_noise_float(vec3(at.x.mul(210), at.y.mul(20), at.z.mul(210))));
  brass = mix(brass, vec3(0.045, 0.085, 0.062), drawn.mul(0.45));
  brass = mix(brass, vec3(0.062, 0.115, 0.082).mul(grains.mul(0.45).add(1)), green.mul(0.85));
  const iron = vec3(0.022, 0.017, 0.014).add(vec3(0.07, 0.025, 0.006).mul(smoothstep(-0.1, 0.5, blotch)));
  const twist = sin(at.y.mul(1050).add(at.x.atan(at.z).mul(3)));
  const hemp = vec3(0.15, 0.115, 0.07).mul(twist.mul(0.28).add(0.85)).mul(grains.mul(0.35).add(1));

  const isCord = which.greaterThan(1.5).and(which.lessThan(2.5));
  const isBell = which.lessThan(0.5);
  const made = new MeshStandardNodeMaterial();
  made.positionNode = position;
  made.colorNode = isCord.select(hemp, isBell.select(brass, iron));
  const normalWorld = turned(varying(attribute('normal', 'vec3')), varying(angle))
    .add(vec3(mx_noise_float(at.mul(75)), mx_noise_float(at.mul(75).add(5)), mx_noise_float(at.mul(75).add(9))).mul(0.09));
  const normal = normalize(cameraViewMatrix.mul(vec4(normalWorld, 0)).xyz);
  made.normalNode = normal;
  made.roughnessNode = isCord.select(float(0.95), mix(mix(float(0.52), float(0.3), rubbed), float(0.85), green));
  made.metalnessNode = isCord.select(float(0), isBell.select(mix(float(0.95), float(0.15), green), float(0.6)));
  made.mrtNode = marked(position, turned(local, before).add(pivot), normal, float(1));

  const mesh = new Mesh(bellGeometry(), made);
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  scene.add(mesh);

  return {
    update(rung, now, before) {
      const since = (time) => (rung === null ? Infinity : time - rung);
      swing.value.set(swingAt(since(now)), swingAt(since(now), true), swingAt(since(before)), swingAt(since(before), true));
    },
  };
}
