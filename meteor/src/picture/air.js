// Laid over the scene after its own smoothing over time, which knows nothing of how dust moves and smears it.
import { HalfFloatType, LinearFilter, Node, NodeMaterial, NodeUpdateType, QuadMesh, RenderTarget, RendererUtils, Vector2, Vector3 } from 'three/webgpu';
import {
  Fn, If, Loop, cos, dot, exp, float, int, max, min, mix, outputStruct, passTexture, screenUV, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { HIT_POINT, UP } from '../event/script.js';
import { awayAt, rayOf, upsampled } from './half.js';

// A short memory, because the smoke changes in place and a long one lags behind it.
const SHARE = 0.3;
// The march is jittered anew every picture, so a paused picture only rests once its history is held.
const HELD_AFTER = 56;

class AirNode extends Node {
  constructor(render) {
    super('vec4');
    this.updateBeforeType = NodeUpdateType.FRAME;
    this.render = render;
  }

  updateBefore(frame) {
    this.render(frame.renderer);
  }
}

const target = (count = 1) => {
  const made = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, count });
  for (const one of made.textures) Object.assign(one, { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  return made;
};

export function createAir({ seen, cloud, trail }) {
  const size = seen.size;
  const [dust, low, smoke, misted, joined, now, kept] = [target(2), target(2), target(2), target(2), target(2), target(), target()];
  const { street, mist } = cloud;
  const share = uniform(1);
  const rest = uniform(0);
  const passed = uniform(0);
  const before = { eye: uniform(new Vector3()), forward: uniform(new Vector3()), right: uniform(new Vector3()), up: uniform(new Vector3()) };
  const drawing = new Vector2();
  let scale = 1;
  let time = 0;
  let was = null;
  let still = 0;
  let count = 0;
  let state;

  const hit = vec3(...HIT_POINT);
  const U = vec3(...UP);

  const compose = () => {
    const [cloudAt, cloudDepth] = [texture(dust.textures[0]), texture(dust.textures[1])];
    const [smokeAt, smokeBehind] = [texture(smoke.textures[0]), texture(smoke.textures[1])];
    const [lowAt, lowDepth] = [texture(low.textures[0]), texture(low.textures[1])];

    // The nearer over the farther, turned over softly where their depths meet, or the edge between them would blink.
    const dustOf = () => {
      const a = vec4(0).toVar();
      const b = vec4(0).toVar();
      const [za, zb] = [float(1e5).toVar(), float(1e5).toVar()];
      If(cloud.shown.greaterThan(0), () => {
        a.assign(cloudAt.sample(screenUV));
        If(a.a.greaterThan(0.001), () => { za.assign(cloudDepth.sample(screenUV).r); });
      });
      If(street.shown.greaterThan(0), () => {
        b.assign(lowAt.sample(screenUV));
        If(b.a.greaterThan(0.001), () => { zb.assign(lowDepth.sample(screenUV).r); });
      });
      const turned = smoothstep(-12, 12, za.sub(zb)).toVar();
      const over = (front, back) => vec4(front.rgb.add(back.rgb.mul(front.a.oneMinus())), front.a.add(back.a.mul(front.a.oneMinus())));
      const rgba = mix(over(a, b), over(b, a), turned).toVar();
      const seenA = a.a.mul(mix(float(1), b.a.oneMinus(), turned)).toVar();
      const seenB = b.a.mul(mix(a.a.oneMinus(), float(1), turned)).toVar();
      const whole = seenA.add(seenB).max(1e-4).toVar();
      return { rgba, depth: za.mul(seenA).add(zb.mul(seenB)).div(whole).toVar(), low: seenB.div(whole).toVar() };
    };
    const stacked = (front, back) => vec4(front.rgb.add(back.rgb.mul(front.a.oneMinus())), front.a.add(back.a.mul(front.a.oneMinus())));
    const color = Fn(() => {
      const d = vec4(0).toVar();
      const s = vec4(0).toVar();
      const b = vec4(0).toVar();
      d.assign(dustOf().rgba);
      If(trail.smoking.greaterThan(0), () => {
        s.assign(smokeAt.sample(screenUV));
        b.assign(smokeBehind.sample(screenUV));
      });
      return stacked(s, stacked(d, b).toVar());
    })();
    const away = Fn(() => {
      const ray = rayOf(seen, screenUV).toVar();
      const both = dustOf();
      const d = both.rgba.a;
      const s = trail.smoking.greaterThan(0).select(smokeAt.sample(screenUV).a.add(smokeBehind.sample(screenUV).a.mul(smokeAt.sample(screenUV).a.oneMinus())), float(0));
      const smoky = trailAway(ray).max(1);
      const far = d.greaterThan(0.01).and(d.greaterThan(s.mul(0.5))).select(both.depth, s.greaterThan(0.01).select(smoky, float(5000)));
      return vec4(far, d, both.low, 1);
    })();
    return [color, away];
  };

  function trailAway(ray) {
    const w = seen.eye.sub(hit);
    const b = dot(ray, U);
    const e = dot(U, w);
    const d = dot(ray, w);
    const along = e.sub(b.mul(d)).div(float(1).sub(b.mul(b)).max(1e-4)).max(0);
    return along.mul(b).sub(d);
  }

  const resolve = (depth) => {
    const [present, facts, history] = [texture(joined.textures[0]), texture(joined.textures[1]), texture(kept.texture)];
    return Fn(() => {
      const uv = screenUV.toVar();
      const mine = awayAt(seen, depth, uv, rayOf(seen, uv)).toVar();
      const sum = vec4(0).toVar();
      const squares = vec4(0).toVar();
      const evened = vec4(0).toVar();
      const weights = float(0).toVar();
      const told = vec4(0).toVar();
      // At rest time alone evens the jitter out, so the neighbours count less there, or they blur the finest lobes. Not
      // left out, because the picture would then jump from soft to sharp at each pause.
      const narrow = rest.greaterThan(0).select(float(1.5), float(1)).toVar();
      Loop(9, ({ i }) => {
        const by = vec2(float(i.mod(int(3))), float(i.div(int(3)))).sub(1).toVar();
        const at = uv.add(by.div(size)).toVar();
        const near = present.sample(at).toVar();
        sum.addAssign(near);
        squares.addAssign(near.mul(near));
        const weight = float(1).div(awayAt(seen, depth, at, rayOf(seen, at)).sub(mine).abs().div(mine).mul(40).add(1)).toVar();
        const counts = weight.mul(exp(dot(by, by).mul(narrow).negate())).toVar();
        evened.addAssign(near.mul(counts));
        weights.addAssign(counts);
        const one = facts.sample(at).toVar();
        told.addAssign(vec4(one.r, one.b, 1, 0).mul(one.g.mul(weight)));
      });
      // Nine neighbours hold the whole range of the jitter. Time alone cannot even it out, because in moving smoke the
      // history is given up too early and leaves the jitter's weave as combed edges.
      const own = evened.div(weights).toVar();
      const out = own.toVar();
      If(share.lessThan(1), () => {
        const old = vec4(0).toVar();
        If(rest.greaterThan(0), () => { old.assign(history.sample(uv)); }).Else(() => {
          // How far off the dust is and how it moves is asked of all nine too: at a thin edge the jitter lets every other
          // point miss the dust, and points that look for their history in different places tear the edge into a comb.
          const dusty = told.z.greaterThan(0.02).toVar();
          const away = dusty.select(told.x.div(told.z.max(1e-4)), facts.sample(uv).r).toVar();
          const p = seen.eye.add(rayOf(seen, uv).mul(away)).toVar();
          If(dusty, () => { p.subAssign(mix(cloud.speedAt(p), street.speedAt(p), told.y.div(told.z)).mul(passed)); });
          const rel = p.sub(before.eye).toVar();
          const z = dot(rel, before.forward).max(0.1).toVar();
          const was = vec2(
            dot(rel, before.right).div(dot(before.right, before.right)).div(z).mul(0.5).add(0.5),
            dot(rel, before.up).div(dot(before.up, before.up)).div(z).mul(-0.5).add(0.5),
          ).toVar();
          Loop(8, ({ i }) => {
            const turn = float(i).mul(Math.PI / 4);
            const near = present.sample(uv.add(vec2(cos(turn), sin(turn)).mul(3).div(size))).toVar();
            sum.addAssign(near);
            squares.addAssign(near.mul(near));
          });
          const mean = sum.div(17).toVar();
          const spread = sqrt(max(squares.div(17).sub(mean.mul(mean)), vec4(0))).toVar();
          // Turned over softly, because a hard clamp cuts the old picture off at one point and not at the next.
          const past = history.sample(was).toVar();
          const far = past.sub(mean).abs().div(spread.add(mean.abs().mul(0.03)).add(0.002)).toVar();
          const lost = smoothstep(1.5, 5, max(max(far.x, far.y), max(far.z, far.w)));
          const inside = was.x.greaterThan(0).and(was.x.lessThan(1)).and(was.y.greaterThan(0)).and(was.y.lessThan(1));
          old.assign(inside.select(mix(past, own, lost), own));
        });
        out.assign(mix(old, own, share));
      });
      return out;
    })();
  };

  let quads = null;
  function build(depth) {
    const quad = (node) => {
      const material = new NodeMaterial();
      material.fragmentNode = node;
      return new QuadMesh(material);
    };
    quads = { dust: quad(cloud.march(depth)), low: quad(street.march(depth)), smoke: quad(trail.march(depth)), mist: quad(mist.march(depth)), join: quad(outputStruct(...compose())), resolve: quad(resolve(depth)) };
  }

  function fit(renderer) {
    renderer.getDrawingBufferSize(drawing);
    const wide = Math.max(1, Math.floor(drawing.x * scale * 0.5));
    const high = Math.max(1, Math.floor(drawing.y * scale * 0.5));
    size.value.set(wide, high);
    if (now.width === wide && now.height === high) return false;
    for (const one of [dust, low, smoke, misted, joined, now, kept]) one.setSize(wide, high);
    return true;
  }

  function judge(resized) {
    const at = seen.eye.value;
    const way = seen.forward.value;
    const jumped = !was || resized || Math.abs(time - was.time) > 0.25 || at.distanceTo(was.eye) > 8 || way.dot(was.forward) < 0.97;
    const same = !jumped && time === was.time && at.equals(was.eye) && way.equals(was.forward) && seen.right.value.equals(was.right);
    still = same ? still + 1 : 0;
    // A plain mean until there are enough pictures, or the first noisy one after a jump stays visible for long.
    count = jumped ? 1 : still > 1 ? count + 1 : Math.min(count + 1, 1 / SHARE);
    share.value = still > 1 && count > HELD_AFTER ? 0 : 1 / count;
    rest.value = still > 1 ? 1 : 0;
    passed.value = was ? time - was.time : 0;
    const past = was ?? { eye: at, forward: way, right: seen.right.value, up: seen.up.value };
    for (const name of Object.keys(before)) before[name].value.copy(past[name]);
    was = { time, eye: at.clone(), forward: way.clone(), right: seen.right.value.clone(), up: seen.up.value.clone() };
  }

  function render(renderer) {
    const dusty = cloud.shown.value > 0;
    const smoky = trail.smoking.value > 0;
    const resized = fit(renderer);
    if (!dusty && !smoky) {
      was = null;
      return;
    }
    judge(resized);
    state = RendererUtils.resetRendererState(renderer, state);
    const draw = (into, mesh) => {
      renderer.setRenderTarget(into);
      mesh.render(renderer);
    };
    if (share.value > 0) {
      if (dusty) draw(dust, quads.dust);
      if (street.shown.value > 0) draw(low, quads.low);
      if (smoky) draw(smoke, quads.smoke);
      if (mist.shown.value > 0) draw(misted, quads.mist);
      draw(joined, quads.join);
      draw(now, quads.resolve);
      renderer.copyTextureToTexture(now.texture, kept.texture);
    }
    RendererUtils.restoreRendererState(renderer, state);
  }

  const node = new AirNode(render);

  return {
    dust: texture(joined.textures[1]),
    over(color, scene) {
      const depth = scene.getTextureNode('depth');
      build(depth);
      const layer = passTexture(node, now.texture);
      const [nearMist, farMist] = misted.textures.map((one) => passTexture(node, one));
      return Fn(() => {
        const base = color.sample(screenUV).toVar();
        const out = base.rgb.toVar();
        If(cloud.shown.greaterThan(0).or(trail.smoking.greaterThan(0)), () => {
          const awayBy = (x, y) => {
            const uv = screenUV.add(vec2(x, y).div(size.mul(2)));
            return awayAt(seen, depth, uv, rayOf(seen, uv)).toVar();
          };
          const mine = awayBy(0, 0);
          const air = upsampled(layer, size, seen, depth, mine).toVar();
          // The depth is jittered from picture to picture and the smoothed scene is not: at an edge the dust would blink.
          const round = [awayBy(-1, 0), awayBy(1, 0), awayBy(0, -1), awayBy(0, 1)];
          const step = round.reduce((most, one) => max(most, one.sub(mine).abs()), float(0));
          If(step.greaterThan(mine.mul(0.06)), () => {
            for (const one of round) air.addAssign(upsampled(layer, size, seen, depth, one));
            air.divAssign(5);
          });
          const laid = (under, over) => under.mul(over.a.oneMinus()).add(over.rgb);
          If(mist.shown.greaterThan(0), () => {
            // In two layers, because the clouds of earth stand inside the dome, so that one side of it lies behind them.
            const behind = laid(out, upsampled(farMist, size, seen, depth, mine).toVar());
            out.assign(laid(laid(behind, air), upsampled(nearMist, size, seen, depth, mine).toVar()));
          }).Else(() => {
            out.assign(laid(out, air));
          });
        });
        return vec4(out, base.a);
      })();
    },
    setTime(value) {
      time = value;
    },
    setScale(value) {
      scale = value;
    },
  };
}
