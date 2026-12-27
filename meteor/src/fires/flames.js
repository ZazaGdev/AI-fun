// Drawn after the dust, into a layer of half size that goes over the whole scene.
import {
  BackSide, BoxGeometry, CustomBlending, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, Node,
  NodeMaterial, NodeUpdateType, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, RenderTarget, RendererUtils, Vector2,
} from 'three/webgpu';
import {
  Break, Fn, If, Loop, attribute, clamp, dot, exp, float, interleavedGradientNoise, length, max, min, mix, normalize, passTexture,
  positionGeometry, screenCoordinate, screenUV, smoothstep, sqrt, texture3D, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { WIND } from '../cloud/grid.js';
import { HIT_AT } from '../event/script.js';
import { awayAt, rayOf, upsampled } from '../picture/half.js';
import { burnAt, flickerAt } from './places.js';

const STEPS = 28;
// How far a flame reaches out and up from its half width and height, with the tongues that tear loose.
const [OUT, UP] = [1.7, 1.45];
const GLOW_OUT = 3.4;

class FlamesNode extends Node {
  constructor(render) {
    super('vec4');
    this.updateBeforeType = NodeUpdateType.FRAME;
    this.render = render;
  }

  updateBefore(frame) {
    this.render(frame.renderer);
  }
}

export function shapeAt(fire, since) {
  const burn = burnAt(fire, since);
  const s = Math.sqrt(burn);
  return { burn, radius: burn ? fire.radius * (0.3 + 0.7 * s) : 0, tall: fire.tall * s };
}

function boxes(count) {
  const unit = new BoxGeometry(2, 1, 2).translate(0, 0.5, 0);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', unit.getAttribute('position'));
  geometry.setIndex(unit.getIndex());
  const rows = ['fireFoot', 'fireShape', 'fireFull'].map((name) => {
    const made = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
    geometry.setAttribute(name, made);
    return made;
  });
  geometry.instanceCount = count;
  return { geometry, rows };
}

export function createFlames({ fires, seen, strike, billows, camera: eye }) {
  const { list } = fires;
  const { geometry, rows: [foot, shape, full] } = boxes(list.length);
  const on = uniform(0);
  const shown = uniform(1);
  const size = uniform(new Vector2(1, 1));
  const drawing = new Vector2();
  const target = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  Object.assign(target.texture, { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  const camera = new OrthographicCamera();
  let scale = 1;
  let group = null;
  let state;

  const [iFoot, iShape, iFull] = ['fireFoot', 'fireShape', 'fireFull'].map((name) => attribute(name, 'vec4'));
  const [vFoot, vShape, vFull] = [iFoot, iShape, iFull].map((v) => varying(v));
  const since = strike.since;
  const noise = (at) => texture3D(billows, at, 0);

  const clipOf = (world) => {
    const to = world.sub(seen.eye);
    const z = dot(to, seen.forward);
    // Without the jitter of the smoothing, or they would tremble in a paused picture.
    return vec4(dot(to, seen.right).div(dot(seen.right, seen.right)), dot(to, seen.up).div(dot(seen.up, seen.up)), z.sub(0.1), z);
  };
  const boxVertex = (wide, high) => {
    const world = iFoot.xyz.add(positionGeometry.mul(vec3(wide, high, wide)));
    return varying(world, 'vFireAt');
  };

  const glowing = (heat) => {
    const color = mix(vec3(0.3, 0.008, 0), vec3(0.8, 0.045, 0.001), smoothstep(0, 0.3, heat)).toVar();
    color.assign(mix(color, vec3(1, 0.16, 0.004), smoothstep(0.2, 0.55, heat)));
    color.assign(mix(color, vec3(1, 0.36, 0.02), smoothstep(0.52, 0.82, heat)));
    color.assign(mix(color, vec3(1, 0.68, 0.2), smoothstep(0.82, 1.05, heat)));
    // Held low, or the tone curve washes the colour out to a pale peach.
    return color.mul(mix(float(1), float(6.5), heat.mul(heat)));
  };

  // The dust is laid before this layer, so what of it lies before a place has to be taken from the fire by hand.
  const veiled = (dust, away) => {
    const veil = dust.sample(screenUV).level(0).toVar();
    return veil.g.mul(smoothstep(-14, 6, away.sub(veil.r))).clamp(0, 1);
  };

  const flameFragment = (depth, dust) => Fn(() => {
    const at = boxVertex(vFoot.w.mul(OUT), vShape.x.mul(UP));
    const ray = normalize(at.sub(seen.eye)).toVar();
    const from = seen.eye.sub(vFoot.xyz).toVar();
    const [wide, high] = [vFoot.w.mul(OUT).toVar(), vShape.x.mul(UP).toVar()];
    // A round bound and not the box itself, which would spend a third of the steps in its empty corners.
    const flat = max(ray.xz.dot(ray.xz), 1e-4).toVar();
    const half = dot(from.xz, ray.xz).div(flat).toVar();
    const inner = half.mul(half).sub(dot(from.xz, from.xz).sub(wide.mul(wide)).div(flat)).toVar();
    const root = sqrt(inner.max(0)).toVar();
    const floor = from.y.negate().div(ray.y).toVar();
    const roof = high.sub(from.y).div(ray.y).toVar();
    const t0 = max(max(half.negate().sub(root), min(floor, roof)), 0.05).toVar();
    const t1 = min(min(half.negate().add(root), max(floor, roof)), awayAt(seen, depth, screenUV, ray)).toVar();
    const sum = vec3(0).toVar();
    const through = float(1).toVar();

    If(inner.greaterThan(0).and(t1.greaterThan(t0)).and(shown.greaterThan(0)), () => {
      const [radius, tall, seed, burn] = [vFoot.w.toVar(), vShape.x.toVar(), vShape.z.toVar(), vShape.y.toVar()];
      // By the full size and not the size now, or the noise would slide as the fire grows.
      const [broad, lofty] = [vFull.x.toVar(), vFull.y.toVar()];
      const tile = max(broad.mul(1.1), 2.2).toVar();
      const speed = lofty.mul(0.3).add(2.2).toVar();
      const rise = since.mul(speed).toVar();
      const long = t1.sub(t0).div(STEPS).toVar();
      // Still in time: a pattern that changed would leave a grain that nothing smooths here.
      const jitter = interleavedGradientNoise(screenCoordinate.xy).mul(0.7).add(0.15).toVar();
      const t = t0.add(long.mul(jitter)).toVar();
      Loop(STEPS, () => {
        If(through.lessThan(0.02), () => { Break(); });
        const q = from.add(ray.mul(t)).toVar();
        const h = q.y.toVar();
        const up = h.div(tall).toVar();
        // The whole fire sways and its top is drawn downwind, more the higher.
        const sway = noise(q.sub(vec3(0, rise.mul(0.7), 0)).div(tile.mul(2.6)).add(seed)).a.sub(0.5);
        const sway2 = noise(q.zxy.sub(vec3(rise.mul(0.7), 0, 0)).div(tile.mul(2.6)).add(seed.mul(3.7))).a.sub(0.5);
        const xz = q.xz.add(vec2(sway, sway2).mul(radius.mul(1.7)).mul(up.clamp(0, 1.4).add(0.15)))
          .sub(vec2(WIND[0], WIND[2]).mul(0.16).mul(h.mul(up.clamp(0, 1.4)))).toVar();
        const out = length(xz).div(radius).toVar();
        If(out.lessThan(1.35).and(up.lessThan(1.45)), () => {
          // Where the fuel lies: several seats of their own heights, or it is one cone.
          const seats = noise(vec3(xz.div(broad.mul(2.3)).add(seed), since.mul(0.045).add(seed))).a;
          const reach = smoothstep(0.3, 0.72, seats).mul(1.15).add(0.2).toVar();
          const v = up.div(reach).toVar();
          // Bent by a slower noise, so that the tongues change their shape and do not merely ride up.
          const bent = q.add(vec3(sway, sway2.mul(0.6), sway.negate()).mul(tile.mul(0.35))).toVar();
          // From the smooth noise and not the billows, whose round lobes make a fire of like puffs.
          const coarse = noise(bent.mul(vec3(1, 0.36, 1)).sub(vec3(0, rise.mul(0.36), 0)).div(tile).add(seed.mul(7.1))).a.sub(0.5).toVar();
          const fine = noise(bent.mul(vec3(1, 0.45, 1)).sub(vec3(0, rise.mul(0.62), 0)).div(tile.mul(0.47)).add(seed.mul(2.3))).a.sub(0.5).toVar();
          const torn = coarse.add(fine.mul(0.65)).toVar();
          const body = v.oneMinus().mul(0.75).sub(out.mul(out).mul(0.65)).add(torn.mul(v.clamp(0, 1.2).mul(2.2).add(3.4))).sub(0.06).toVar();
          const flame = smoothstep(0, 0.3, body).mul(smoothstep(0, 0.35, h)).toVar();
          const bed = smoothstep(0.04, 0.2, fine.add(coarse.mul(0.5))).mul(smoothstep(1.1, 0.5, out)).mul(smoothstep(0.9, 0.1, h)).toVar();
          If(flame.add(bed).greaterThan(0.001), () => {
            const heat = clamp(body.mul(0.7).add(v.oneMinus().mul(0.38)).add(fine.mul(1.2)).sub(0.04), 0, 1.05).toVar();
            const emit = glowing(heat).mul(flame).add(vec3(1, 0.2, 0.012).mul(bed.mul(2.6))).toVar();
            // Soot above the flames hides what is behind them and gives no light.
            const sigma = flame.mul(1.25).add(bed).toVar();
            const step = exp(sigma.mul(long).negate()).toVar();
            sum.addAssign(emit.mul(through).mul(long).mul(0.85));
            through.mulAssign(step);
          });
        });
        t.addAssign(long);
      });
    });
    const clear = veiled(dust, t0).mul(0.93).oneMinus();
    const cover = through.oneMinus().mul(clear);
    return vec4(sum.mul(clear), cover);
  });

  const glowFragment = (depth, dust) => Fn(() => {
    const at = boxVertex(vFoot.w.mul(GLOW_OUT * 2), vFoot.w.mul(GLOW_OUT * 2));
    const ray = normalize(at.sub(seen.eye)).toVar();
    const heart = vFoot.xyz.add(vec3(0, vShape.x.mul(0.45), 0)).toVar();
    const rel = heart.sub(seen.eye).toVar();
    const wall = awayAt(seen, depth, screenUV, ray).toVar();
    const along = clamp(dot(rel, ray), 0, wall).toVar();
    const spot = seen.eye.add(ray.mul(along)).toVar();
    // Flat, ragged and by the size of each fire, or far fires stand in the dust as a row of like balls.
    const off = spot.sub(heart).mul(vec3(1, 1.8, 1)).toVar();
    const dusty = veiled(dust, length(rel)).toVar();
    const spread = vFoot.w.mul(dusty.mul(1.9).add(1.15)).toVar();
    const clumps = noise(spot.sub(vec3(0, since.mul(2.2), 0)).div(spread.mul(3.2)).add(vShape.z)).a.sub(0.5).mul(dusty).mul(4).add(1).max(0.1).toVar();
    const fall = exp(off.dot(off).div(spread.mul(spread).mul(clumps)).negate()).toVar();
    const big = vShape.y.sqrt().mul(vFull.x.div(4.5).mul(vFull.x.div(4.5)).add(0.3));
    const power = big.mul(dusty.mul(dusty).mul(0.95).add(0.04)).mul(clumps).mul(shown).mul(vShape.w);
    return vec4(vec3(1, 0.3, 0.045).mul(fall.mul(power)), 0);
  });

  function material(vertex, fragment) {
    const made = new NodeMaterial();
    Object.assign(made, {
      vertexNode: vertex, fragmentNode: fragment, transparent: true, depthTest: false, depthWrite: false, side: BackSide,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    });
    return made;
  }

  function build(depth, dust) {
    const vertexOf = (wide, high) => clipOf(iFoot.xyz.add(positionGeometry.mul(vec3(wide, high, wide))));
    const glow = new Mesh(geometry, material(vertexOf(iFoot.w.mul(GLOW_OUT * 2), iFoot.w.mul(GLOW_OUT * 2)), glowFragment(depth, dust)()));
    const flame = new Mesh(geometry, material(vertexOf(iFoot.w.mul(OUT), iShape.x.mul(UP)), flameFragment(depth, dust)()));
    glow.renderOrder = 0;
    flame.renderOrder = 1;
    group = new Group();
    for (const mesh of [glow, flame]) {
      mesh.frustumCulled = false;
      group.add(mesh);
    }
  }

  // Far ones first, because each is laid over what was drawn before it.
  const order = list.map((fire) => fire);
  const awayOf = (fire) => (fire.x - eye.position.x) ** 2 + (fire.z - eye.position.z) ** 2;

  function update(time) {
    const after = time - HIT_AT;
    order.sort((a, b) => awayOf(b) - awayOf(a));
    let burning = false;
    order.forEach((fire, i) => {
      const { burn, radius, tall } = shapeAt(fire, after);
      burning ||= burn > 0;
      foot.array.set([fire.x, fire.y, fire.z, radius], i * 4);
      shape.array.set([tall, burn, fire.seed, fires.calm ? 1 : flickerAt(fire, after)], i * 4);
      full.array.set([fire.radius, fire.tall, 0, 0], i * 4);
    });
    for (const one of [foot, shape, full]) one.needsUpdate = true;
    on.value = burning && !fires.calm ? 1 : 0;
    shown.value = fires.calm ? 0 : 1;
  }

  function render(renderer) {
    renderer.getDrawingBufferSize(drawing);
    const wide = Math.max(1, Math.floor(drawing.x * scale * 0.5));
    const high = Math.max(1, Math.floor(drawing.y * scale * 0.5));
    size.value.set(wide, high);
    if (target.width !== wide || target.height !== high) target.setSize(wide, high);
    // Drawn from the hit on although nothing burns yet, so that its programs are built while loading.
    if (since.value < 0) return;
    state = RendererUtils.resetRendererState(renderer, state);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.render(group, camera);
    RendererUtils.restoreRendererState(renderer, state);
  }

  const node = new FlamesNode(render);

  return {
    update,
    over(color, scene, dust) {
      const depth = scene.getTextureNode('depth');
      build(depth, dust);
      const layer = passTexture(node, target.texture);
      return Fn(() => {
        const out = color.toVar();
        If(on.greaterThan(0), () => {
          const mine = awayAt(seen, depth, screenUV, rayOf(seen, screenUV)).toVar();
          const laid = upsampled(layer, size, seen, depth, mine).toVar();
          out.assign(vec4(out.rgb.mul(laid.a.oneMinus()).add(laid.rgb), out.a));
        });
        return out;
      })();
    },
    setScale(value) {
      scale = value;
    },
  };
}
