import { CapsuleGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, ShaderMaterial, SphereGeometry, Vector2 } from 'three';
import { BOTS } from '../sim/feel.js';
import { EMBER, EMBER_HOT } from './colours.js';
import { LIGHT_GLSL } from './lighting.js';

const TURN = 9;

export function createBodyMaterial(uniforms) {
  return new ShaderMaterial({
    uniforms: { ...uniforms, uRim: { value: 1 } },
    vertexShader: `
      varying vec3 vAt;
      varying vec3 vNormal;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vAt = world.xyz;
        vNormal = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uRim;
      varying vec3 vAt;
      varying vec3 vNormal;
      ${LIGHT_GLSL}
      void main() {
        vec3 n = normalize(vNormal);
        vec3 view = normalize(vAt - cameraPosition);
        float rim = pow(1.0 - max(dot(-view, n), 0.0), 3.2);
        vec3 light = gather(vAt, n, 0.55);
        vec3 gloss = mirrored(vAt, n, reflect(view, n), 0.12);
        vec3 colour = light * (0.004 + 0.3 * rim) + gloss * (0.02 + 0.35 * rim) + vec3(0.012, 0.016, 0.05) * rim * uRim;
        gl_FragColor = vec4(colour, 1.0);
      }
    `,
  });
}

function limb(material, radius, long) {
  const mesh = new Mesh(new CapsuleGeometry(radius, long, 6, 14), material);
  // Hung from its upper end, so that turning the holder swings it like a limb.
  mesh.position.y = -long / 2;
  const holder = new Group();
  holder.add(mesh);
  return holder;
}

function createFigure(material) {
  const root = new Group();
  const add = (mesh, x, y, z) => {
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };

  // One turned body from hips to neck, so that no seam of separate parts shows against the light.
  const profile = [[0.001, 0.86], [0.09, 0.885], [0.12, 0.95], [0.096, 1.08], [0.11, 1.18], [0.152, 1.3], [0.178, 1.4], [0.165, 1.465], [0.09, 1.515], [0.035, 1.53], [0.001, 1.535]];
  add(new Mesh(new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 28), material), 0, 0, 0).scale.z = 0.66;
  add(new Mesh(new SphereGeometry(0.115, 24, 18), material), 0, 1.69, 0).scale.set(0.92, 1.12, 1);
  add(new Mesh(new CapsuleGeometry(0.038, 0.07, 4, 10), material), 0, 1.54, 0);

  const legs = [-1, 1].map((side) => {
    const hip = add(limb(material, 0.062, 0.36), side * 0.095, 0.93, 0);
    const knee = limb(material, 0.046, 0.4);
    knee.position.y = -0.43;
    hip.add(knee);
    return { hip, knee };
  });
  // The figure faces -z, so its right hand is at +x.
  const arms = [-1, 1].map((side) => {
    add(new Mesh(new SphereGeometry(0.05, 16, 12), material), side * 0.168, 1.43, 0);
    const shoulder = add(limb(material, 0.04, 0.28), side * BOTS.muzzle.right * 1.13, 1.43, 0);
    const elbow = limb(material, 0.035, 0.27);
    elbow.position.y = -0.3;
    shoulder.add(elbow);
    return { shoulder, elbow };
  });

  const ember = new MeshBasicMaterial();
  const cores = [-1, 1].map((face) => {
    const core = add(new Mesh(new SphereGeometry(0.036, 16, 12), ember), 0, 1.3, face * 0.102);
    core.scale.z = 0.5;
    return core;
  });

  return { root, legs, arms, ember, cores, facing: null, at: 0 };
}

const clamp = (x) => Math.min(1, Math.max(0, x));
const soft = (x) => x * x * (3 - 2 * x);

export function createFigures(uniforms, scene) {
  const material = createBodyMaterial(uniforms);
  const figures = [];

  function pose(figure, bot, at, history, time) {
    const aimed = history.aimed[bot.id] ?? -Infinity;
    const fired = history.fired[bot.id] ?? -Infinity;
    const raising = bot.state === 'aim' ? soft(clamp((time - aimed) / 0.22)) : 0;
    const lowering = time >= fired ? 1 - soft(clamp((time - fired - 0.3) / 0.5)) : 0;
    const raised = Math.max(raising, lowering);
    const walking = bot.state === 'walk' ? 1 - raised : 0;
    const phase = time * 7.2 + bot.id * 2.1;

    const wanted = bot.facing;
    if (figure.facing === null || time < figure.at) figure.facing = wanted;
    else {
      const gap = Math.atan2(Math.sin(wanted - figure.facing), Math.cos(wanted - figure.facing));
      const most = TURN * (time - figure.at);
      figure.facing += Math.max(-most, Math.min(most, gap));
    }
    figure.at = time;

    figure.root.position.set(at.x, Math.abs(Math.sin(phase)) * 0.025 * walking, at.z);
    figure.root.rotation.y = figure.facing;
    figure.legs.forEach(({ hip, knee }, i) => {
      const swing = Math.sin(phase + i * Math.PI) * walking;
      hip.rotation.x = swing * 0.5;
      knee.rotation.x = -Math.max(0, Math.cos(phase + i * Math.PI)) * 0.7 * walking;
    });
    figure.arms.forEach(({ shoulder, elbow }, i) => {
      const side = i ? 1 : -1;
      const gun = i === 1 ? raised : 0;
      shoulder.rotation.x = -side * Math.sin(phase) * 0.3 * walking + gun * 1.5;
      shoulder.rotation.z = side * 0.09 * (1 - gun);
      elbow.rotation.x = 0.25 * (1 - gun);
    });
  }

  return {
    update(shown, history, glow) {
      const lights = [];
      const { bots } = shown.fight;
      while (figures.length < bots.length) {
        const figure = createFigure(material);
        figures.push(figure);
        scene.add(figure.root);
      }
      figures.forEach((figure, i) => {
        const bot = bots[i];
        figure.root.visible = !!bot?.alive;
        if (!bot?.alive) return void (figure.facing = null);
        const at = shown.bots[i];
        pose(figure, bot, at, history, shown.time);
        const aiming = bot.state === 'aim' ? clamp((shown.time - (history.aimed[bot.id] ?? shown.time)) / BOTS.aim) : 0;
        const beat = 1 + 0.12 * Math.sin(shown.time * 5 + bot.id);
        const swell = beat + aiming * aiming * 4;
        figure.ember.color.setRGB(...EMBER.map((c, k) => (c + (EMBER_HOT[k] - c) * aiming) * 1.7 * swell));
        figure.cores.forEach((core) => core.scale.setScalar(1 + aiming * 0.8).setZ((1 + aiming) * 0.5));
        const sin = Math.sin(figure.facing);
        const cos = Math.cos(figure.facing);
        const chest = [at.x - sin * 0.22, 1.3, at.z - cos * 0.22];
        lights.push({ at: chest, colour: EMBER.map((c) => c * 0.055 * swell), size: 0.22 });
        // The halo is drawn a little towards the eye, so that the figure's own body does not hide the ember from behind.
        const to = [shown.x - at.x, 0, shown.z - at.z];
        const far = Math.hypot(to[0], to[2]) || 1;
        const front = [at.x + (to[0] / far) * 0.24, 1.3, at.z + (to[2] / far) * 0.24];
        glow(front, EMBER, 0.3 * swell, 0.2 + aiming * 0.2);
        glow(front, EMBER_HOT, 0.4 * swell, 0.065);
      });
      return lights;
    },
  };
}
