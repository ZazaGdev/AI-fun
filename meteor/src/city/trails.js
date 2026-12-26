// Drawn after the dust, which is laid over the whole scene, into a layer of their own that goes over it.
import {
  BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, HalfFloatType, LinearFilter, Mesh, Node, NodeMaterial, NodeUpdateType, OneFactor,
  OneMinusSrcAlphaFactor, OrthographicCamera, RenderTarget, RendererUtils, Vector2,
} from 'three/webgpu';
import {
  Fn, If, abs, attribute, clamp, cross, dot, exp, float, max, min, mix, normalize, passTexture, positionGeometry, pow, screenUV, select, smoothstep, sqrt,
  texture3D, uniform, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import { drawnTrails } from '../blast/drawn-trails.js';
import { BILLOW_MEAN } from '../cloud/billows.js';
import { WIND } from '../cloud/grid.js';
import { DUST } from '../cloud/street-march.js';
import { pathAt } from '../materials/flying.js';
import { awayAt } from '../picture/half.js';

// Of two points of the screen, or a thinner ribbon breaks into dashes that blink as it moves.
const NARROWEST = 2.5;

class TrailsNode extends Node {
  constructor(render) {
    super('vec4');
    this.updateBeforeType = NodeUpdateType.FRAME;
    this.render = render;
  }

  updateBefore(frame) {
    this.render(frame.renderer);
  }
}

export function ribbonGeometry(ribbons) {
  const count = ribbons.reduce((sum, one) => sum + one.points * 2, 0);
  const position = new Float32Array(count * 3);
  const data = ['trailFrom', 'trailSpeed', 'trailSpan', 'trailLook', 'trailGives', 'trailTorn'].map((name) => [name, new Float32Array(count * 4)]);
  const index = [];
  // The last vertex buffer of the eight that every card takes.
  const holes = new Float32Array(count);
  let at = 0;
  for (const one of ribbons) {
    const own = [
      [...one.from, one.start], [...one.speed, one.drag], [one.lands, one.back, one.thin, one.sink], [one.narrow, one.wide, ...one.floor],
      [one.begin, one.stop, ...one.ramp], [one.bend, one.grain, one.sun, one.spread],
    ];
    for (let k = 0; k < one.points; k++) {
      for (const side of [-1, 1]) {
        // Under nought for a kick, which needs no attribute of its own that way.
        position.set([k / (one.points - 1), side, one.kind === 'kick' ? -one.strength : one.strength], at * 3);
        data.forEach(([, array], i) => array.set(own[i], at * 4));
        holes[at] = one.holes;
        at++;
      }
      if (k) index.push(at - 4, at - 3, at - 2, at - 2, at - 3, at - 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  for (const [name, array] of data) geometry.setAttribute(name, new BufferAttribute(array, 4));
  geometry.setAttribute('trailHoles', new BufferAttribute(holes, 1));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(index), 1));
  return geometry;
}

export function createTrails({ thrown, seen, strike, sky, shade, billows }) {
  const ribbons = drawnTrails(thrown);
  const on = uniform(0);
  const pixel = uniform(0.001);
  const drawing = new Vector2();
  const target = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  Object.assign(target.texture, { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  const camera = new OrthographicCamera();
  let scale = 1;
  let mesh = null;
  let state;

  const [vAt, vDrift, vColor] = ['vTrailAt', 'vTrailDrift', 'vTrailColor'].map((name) => varyingProperty('vec3', name));
  const [vSide, vAlpha, vSun, vGrain, vAged, vHoles] = ['vTrailSide', 'vTrailAlpha', 'vTrailSun', 'vTrailGrain', 'vTrailAged', 'vTrailHoles'].map((name) => varyingProperty('float', name));
  const sun = vec3(sky.sun.x, sky.sun.y, sky.sun.z);
  const sunLight = vec3(sky.sunColor.r, sky.sunColor.g, sky.sunColor.b).mul(sky.sunLight);
  const lobe = (g, mu) => float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5));

  // The path is a copy of parcelAt in blast/drawn-trails.js: change both together.
  const vertex = Fn(() => {
    const u = positionGeometry.x;
    const side = positionGeometry.y;
    const kick = positionGeometry.z.lessThan(0);
    const [from, speed, span, look, gives, rough] = ['trailFrom', 'trailSpeed', 'trailSpan', 'trailLook', 'trailGives', 'trailTorn'].map((name) => attribute(name, 'vec4'));
    const [start, drag] = [from.w, speed.w];
    const [lands, back, thin, sink] = [span.x, span.y, span.z, span.w];
    const [begin, stop] = [gives.x, gives.y];
    const since = strike.since;
    const last = min(lands, stop).toVar();
    const head = min(since, last).toVar();
    const tail = max(begin, head.sub(back)).toVar();
    const bornAt = (v) => head.sub(head.sub(tail).mul(v.mul(v.mul(0.5).add(0.5))));
    const end = pathAt(from.xyz, speed.xyz, drag, lands.sub(start)).toVar();
    const way = max(end.xz.sub(from.xz).length(), 0.1).toVar();
    const centreAt = (born) => {
      const age = since.sub(born).toVar();
      const drifted = select(age.lessThan(1), age.mul(age).mul(0.5), age.sub(0.5)).toVar();
      const path = pathAt(from.xyz, speed.xyz, drag, born.sub(start)).toVar();
      const floor = mix(look.z, look.w, path.xz.sub(from.xz).length().div(way).clamp(0, 1));
      const y = max(path.y.sub(sink.mul(drifted)), min(path.y, floor));
      // Read where the dust was left, so that its bends stay with the air and do not run along with the stone.
      const broad = texture3D(billows, path.div(61), 0).toVar();
      const fine = texture3D(billows, path.div(17).add(0.61), 0).toVar();
      const bend = vec2(broad.a.sub(0.5).add(fine.a.sub(0.5).mul(0.6)), broad.r.sub(BILLOW_MEAN[0]).mul(0.6).add(fine.g.sub(BILLOW_MEAN[1]).mul(0.4)))
        .mul(min(age, 4)).mul(rough.x).toVar();
      const at = vec3(path.x.add(drifted.mul(WIND[0])).add(bend.x), y, path.z.add(drifted.mul(WIND[2])).add(bend.y)).toVar();
      // Never a line of even width: it swells and narrows where the dust was left.
      return { at, moved: at.sub(path), swell: fine.a.mul(1.5).add(0.25) };
    };
    const apart = float(0.07);
    const born = bornAt(u).toVar();
    const age = since.sub(born).toVar();
    const here = centreAt(born);
    const along = centreAt(bornAt(max(u.sub(apart), 0))).at.sub(centreAt(bornAt(min(u.add(apart), 1))).at).toVar();
    // Nothing tells the way in the moment a ribbon is born, so the stone's own speed does.
    along.assign(select(along.length().lessThan(0.05), speed.xyz, along));
    const rel = here.at.sub(seen.eye).toVar();
    const dist = max(rel.length(), 0.5).toVar();
    const ray = rel.div(dist).toVar();
    const crossed = cross(normalize(along), ray).toVar();
    const slant = crossed.length().toVar();
    const right = seen.right.normalize().toVar();
    const across = crossed.div(max(slant, 1e-4)).toVar();
    const sideways = normalize(mix(right.mul(select(dot(across, right).lessThan(0), float(-1), float(1))), across, smoothstep(0.03, 0.25, slant))).toVar();
    const width = mix(look.x, look.y, sqrt(clamp(age.div(rough.w), 0, 1))).add(max(age.sub(4), 0).mul(0.3)).mul(here.swell).toVar();
    const shown = max(width, dist.mul(pixel).mul(NARROWEST)).toVar();
    // Spread to its own width where it comes straight at the eye, or it would be a dot there.
    const spread = cross(ray, sideways).mul(float(0.5).sub(u)).mul(shown).mul(smoothstep(0.1, 0.5, slant).oneMinus());
    const p = here.at.add(sideways.mul(side).mul(shown.mul(0.5))).add(spread).toVar();

    const young = select(kick, float(1), mix(float(1), float(0.4), smoothstep(0, 4, born.sub(begin))));
    const cut = select(kick, float(1), smoothstep(0, 1, head.sub(back).sub(begin)));
    // A copy of givenAt in blast/drawn-trails.js.
    const given = smoothstep(begin.sub(0.01), begin.add(gives.z), born).mul(smoothstep(stop.sub(max(gives.w, 0.001)), stop, born).oneMinus());
    vAlpha.assign(abs(positionGeometry.z).mul(young).mul(given)
      .mul(smoothstep(thin.mul(0.2), thin, age).oneMinus())
      .mul(mix(float(1), smoothstep(0.45, 1, u).oneMinus(), cut))
      .mul(mix(float(0.3), float(1), smoothstep(0, 0.05, u)))
      // Drawn out at the upper end once the stone has left it, or it would end there with a blunt cut.
      .mul(mix(float(1), smoothstep(0, 0.3, u), smoothstep(0, 1, since.sub(last))))
      .mul(smoothstep(2, 14, dist))
      .mul(width.div(shown).pow(0.6)));
    vAt.assign(p);
    vDrift.assign(here.moved);
    vSide.assign(side);
    vSun.assign(dot(sideways, sun));
    vGrain.assign(rough.y);
    vHoles.assign(attribute('trailHoles', 'float'));
    vAged.assign(age.div(thin).clamp(0, 1));
    const mu = dot(ray, sun).toVar();
    const phase = lobe(0.6, mu).mul(0.34).add(lobe(-0.2, mu).mul(0.36));
    const lit = shade.sunAt(here.at).mul(0.65).add(0.35);
    // Far less sun than the street dust takes, or so thin a thing shows salmon pink before the sky and not brown.
    const colour = vec3(...DUST).mul(sunLight.mul(phase.add(0.16)).mul(lit).mul(rough.z).add(vec3(0.21, 0.16, 0.12)));
    vColor.assign(mix(colour, sky.haze, float(1).sub(exp(dist.div(9000).negate())).mul(0.85)));

    const to = p.sub(seen.eye).toVar();
    const z = dot(to, seen.forward);
    // Set out by the camera's own directions, without the jitter of the smoothing, or they would tremble in a paused picture.
    const clip = vec4(dot(to, seen.right).div(dot(seen.right, seen.right)), dot(to, seen.up).div(dot(seen.up, seen.up)), z.sub(0.1), z);
    const alive = since.greaterThanEqual(begin).and(since.sub(last).lessThan(thin));
    return select(alive, clip, vec4(2, 2, 0, 1));
  });

  const fragment = (depth, dust) => Fn(() => {
    // Fixed to the place in the air, or the torn shapes would run along the ribbon with the stone.
    const q = vAt.sub(vDrift).div(vGrain).toVar();
    const broad = texture3D(billows, q.div(37)).toVar();
    const fine = texture3D(billows, q.div(11).add(0.37)).toVar();
    const torn = abs(vSide).add(broad.a.sub(0.5).mul(1.5)).add(fine.a.sub(0.5).mul(1.8)).add(fine.r.sub(BILLOW_MEAN[0]).mul(1.2));
    const low = vAged.mul(0.16).add(vHoles);
    const gaps = smoothstep(low, low.add(0.26), broad.a.mul(0.65).add(fine.a.mul(0.35)));
    const rel = vAt.sub(seen.eye).toVar();
    const dist = rel.length().toVar();
    const wall = awayAt(seen, depth, screenUV, rel.div(dist));
    const veil = dust.sample(screenUV).level(0).toVar();
    const alpha = vAlpha.mul(smoothstep(1, 0.15, torn)).mul(gaps).mul(fine.r.mul(0.8).add(0.55))
      // Where the noise tears outward the ribbon's own straight border would show.
      .mul(smoothstep(1, 0.55, abs(vSide)))
      .mul(smoothstep(0, 1.2, wall.sub(dist)))
      // The root, because the dust's one distance stands for all its depth and trails would show through its thin parts.
      .mul(sqrt(veil.g.max(0)).mul(smoothstep(-14, 6, dist.sub(veil.r))).oneMinus()).clamp(0, 1).toVar();
    const colour = vColor.mul(vSide.mul(vSun).mul(0.35).add(1)).mul(broad.r.mul(0.5).add(0.68));
    return vec4(colour.mul(alpha), alpha);
  });

  function build(depth, dust) {
    const material = new NodeMaterial();
    Object.assign(material, {
      vertexNode: vertex(), fragmentNode: fragment(depth, dust)(), transparent: true, depthTest: false, depthWrite: false, side: DoubleSide,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    });
    mesh = new Mesh(ribbonGeometry(ribbons), material);
    mesh.frustumCulled = false;
  }

  function render(renderer) {
    renderer.getDrawingBufferSize(drawing);
    const wide = Math.max(1, Math.floor(drawing.x * scale));
    const high = Math.max(1, Math.floor(drawing.y * scale));
    if (target.width !== wide || target.height !== high) target.setSize(wide, high);
    on.value = strike.since.value >= 0 ? 1 : 0;
    if (!on.value) return;
    pixel.value = (2 * seen.up.value.length()) / high;
    state = RendererUtils.resetRendererState(renderer, state);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.render(mesh, camera);
    RendererUtils.restoreRendererState(renderer, state);
  }

  const node = new TrailsNode(render);

  return {
    over(color, scene, dust) {
      build(scene.getTextureNode('depth'), dust);
      const layer = passTexture(node, target.texture);
      return Fn(() => {
        const out = color.toVar();
        If(on.greaterThan(0), () => {
          const laid = layer.sample(screenUV).toVar();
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
