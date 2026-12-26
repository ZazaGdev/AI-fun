import {
  BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, HalfFloatType, LinearFilter, Mesh, Node, NodeMaterial, NodeUpdateType,
  OneFactor, OrthographicCamera, RenderTarget, RendererUtils, Vector2,
} from 'three/webgpu';
import {
  Fn, If, attribute, cross, dot, exp, float, max, mix, normalize, passTexture, positionGeometry, screenUV, select, smoothstep, uniform, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import { HIT_AT } from '../event/script.js';
import { awayAt } from '../picture/half.js';
import { createSparks, sparkAt } from './sparks.js';

const FROM = 3.2;
const TILL = 2;
const SHINE = 220;
// From the round front end to the round back end: how far back along the piece, and how far out past its end.
const SECTIONS = [[0, 1], [0, 0], [1, 0], [1, -1]];
const CORNERS = SECTIONS.length * 2;

export const shardsOn = (time) => time >= HIT_AT - FROM && time <= HIT_AT + TILL;

class ShardsNode extends Node {
  constructor(render) {
    super('vec4');
    this.updateBeforeType = NodeUpdateType.FRAME;
    this.render = render;
  }

  updateBefore(frame) {
    this.render(frame.renderer);
  }
}

export function createRibbons(count) {
  const geometry = new BufferGeometry();
  const moving = [['position', 3], ['shardWay', 4], ['shardLight', 3]].map(([name, size]) => {
    const made = new BufferAttribute(new Float32Array(count * CORNERS * size), size);
    made.setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, made);
    return made;
  });
  const [position, way, light] = moving;
  const shape = new Float32Array(count * CORNERS * 4);
  const index = [];
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < CORNERS; k++) {
      const [along, past] = SECTIONS[k >> 1];
      shape.set([k & 1 ? 1 : -1, along, past, 0], (i * CORNERS + k) * 4);
      const at = i * CORNERS + k;
      if (k >= 2 && !(k & 1)) index.push(at - 2, at - 1, at, at, at - 1, at + 1);
    }
  }
  const fixed = new BufferAttribute(shape, 4);
  fixed.setUsage(DynamicDrawUsage);
  geometry.setAttribute('shardShape', fixed);
  geometry.setIndex(index);

  function write(i, { front, back, forward, wide, least, color }) {
    for (let k = 0; k < CORNERS; k++) {
      const at = i * CORNERS + k;
      position.array.set(SECTIONS[k >> 1][0] ? back : front, at * 3);
      way.array.set([...forward, wide], at * 4);
      light.array.set(color, at * 3);
      shape[at * 4 + 3] = least;
    }
  }

  return {
    geometry,
    write,
    done() {
      for (const one of [...moving, fixed]) one.needsUpdate = true;
    },
  };
}

export function createShards({ seen }) {
  const sparks = createSparks();
  const ribbons = createRibbons(sparks.length);
  const on = uniform(0);
  const pixel = uniform(0.001);
  const drawing = new Vector2();
  const target = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  Object.assign(target.texture, { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  const camera = new OrthographicCamera();
  let scale = 1;
  let mesh = null;
  let state;

  const [vAt, vLight] = ['vShardAt', 'vShardLight'].map((name) => varyingProperty('vec3', name));
  const vIn = varyingProperty('vec2', 'vShardIn');
  const vAlong = varyingProperty('float', 'vShardAlong');

  const vertex = Fn(() => {
    const [way, shape] = ['shardWay', 'shardShape'].map((name) => attribute(name, 'vec4'));
    const light = attribute('shardLight', 'vec3');
    const rel = positionGeometry.sub(seen.eye).toVar();
    const dist = max(rel.length(), 0.5).toVar();
    const ray = rel.div(dist).toVar();
    const crossed = cross(way.xyz, ray).toVar();
    const slant = crossed.length().toVar();
    const right = seen.right.normalize().toVar();
    const across = crossed.div(max(slant, 1e-4)).toVar();
    const sideways = normalize(mix(right.mul(select(dot(across, right).lessThan(0), float(-1), float(1))), across, smoothstep(0.02, 0.15, slant))).toVar();
    const onward = cross(ray, sideways).toVar();
    onward.mulAssign(select(dot(onward, way.xyz).lessThan(0), float(-1), float(1)));
    const shown = max(way.w, dist.mul(pixel).mul(shape.w)).toVar();
    const p = positionGeometry.add(sideways.mul(shape.x).add(onward.mul(shape.z)).mul(shown.mul(0.5))).toVar();

    vAt.assign(p);
    vIn.assign(vec2(shape.x, shape.z));
    vAlong.assign(shape.y);
    vLight.assign(light);

    const to = p.sub(seen.eye).toVar();
    const z = dot(to, seen.forward);
    // Without the jitter of the smoothing, or they would tremble in a paused picture.
    const clip = vec4(dot(to, seen.right).div(dot(seen.right, seen.right)), dot(to, seen.up).div(dot(seen.up, seen.up)), z.sub(0.1), z);
    return select(light.r.greaterThan(0), clip, vec4(2, 2, 0, 1));
  });

  const fragment = (depth, dust) => Fn(() => {
    const soft = exp(dot(vIn, vIn).mul(-3)).sub(Math.exp(-3)).div(1 - Math.exp(-3)).max(0);
    const fade = vAlong.oneMinus().max(0).pow(1.7).mul(0.93).add(0.07);
    const rel = vAt.sub(seen.eye).toVar();
    const dist = rel.length().toVar();
    const wall = awayAt(seen, depth, screenUV, rel.div(dist));
    const veil = dust.sample(screenUV).level(0).toVar();
    const clear = veil.g.mul(smoothstep(-14, 6, dist.sub(veil.r))).mul(0.9).oneMinus().max(0);
    return vec4(vLight.mul(soft).mul(fade).mul(smoothstep(0, 4, wall.sub(dist))).mul(clear), 1);
  });

  function build(depth, dust) {
    const material = new NodeMaterial();
    Object.assign(material, {
      vertexNode: vertex(), fragmentNode: fragment(depth, dust)(), transparent: true, depthTest: false, depthWrite: false, side: DoubleSide,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor,
    });
    mesh = new Mesh(ribbons.geometry, material);
    mesh.frustumCulled = false;
  }

  function update(time) {
    on.value = shardsOn(time) ? 1 : 0;
    if (!on.value) return;
    sparks.forEach((spark, i) => {
      const { at, tail, power, color } = sparkAt(spark, time);
      ribbons.write(i, {
        front: at, back: tail, forward: spark.dir, wide: 0.5 + 3 * spark.size, least: 2 + 3.5 * spark.size,
        color: color.map((c) => c * power * SHINE),
      });
    });
    ribbons.done();
  }

  function render(renderer) {
    renderer.getDrawingBufferSize(drawing);
    const wide = Math.max(1, Math.floor(drawing.x * scale));
    const high = Math.max(1, Math.floor(drawing.y * scale));
    if (target.width !== wide || target.height !== high) target.setSize(wide, high);
    if (!on.value) return;
    pixel.value = (2 * seen.up.value.length()) / high;
    state = RendererUtils.resetRendererState(renderer, state);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.render(mesh, camera);
    RendererUtils.restoreRendererState(renderer, state);
  }

  const node = new ShardsNode(render);

  return {
    update,
    light(depth, dust) {
      build(depth, dust);
      const layer = passTexture(node, target.texture);
      return Fn(() => {
        const out = vec3(0).toVar();
        If(on.greaterThan(0), () => { out.assign(layer.sample(screenUV).rgb); });
        return out;
      })();
    },
    setScale(value) {
      scale = value;
    },
  };
}
