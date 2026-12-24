import { ClampToEdgeWrapping, DataTexture, FloatType, LinearFilter, RedFormat } from 'three/webgpu';
import { abs, dot, float, floor, fract, length, log, log2, max, min, mix, sin, smoothstep, sqrt, tanh, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { incoming } from '../event/script.js';
import { GRID } from '../ground/height.js';

const SIZE = [GRID.nx, GRID.nz];
const [FROM, SPAN] = [-60, 512];
export const CHOP_TILE = 23;
const CHOP_FINE = 7.3;
const CLIMB = 2;
export const BAY_END = 32;

// Ends on the beach, because on land houses break the front up and its wall is only a slope of foam.
export const bayAt = (x) => smoothstep(BAY_END, 4, x);
export const inBay = (x) => x.lessThan(BAY_END);

function scriptTexture() {
  const count = 2048;
  const data = Float32Array.from({ length: count }, (_, i) => incoming(FROM + ((i + 0.5) / count) * SPAN));
  const made = new DataTexture(data, count, 1, RedFormat, FloatType);
  Object.assign(made, { magFilter: LinearFilter, minFilter: LinearFilter, wrapS: ClampToEdgeWrapping, needsUpdate: true });
  return made;
}

/** Smooth reading of a grid, because straight lines between the cells show as facets in reflections. */
export function bicubic(source, uv, [w, h]) {
  const at = uv.mul(vec2(w, h)).sub(0.5).toVar();
  const i = floor(at).toVar();
  const f = fract(at).toVar();
  const f2 = f.mul(f);
  const f3 = f2.mul(f);
  const w0 = float(1).sub(f).pow(3).div(6);
  const w1 = f3.mul(3).sub(f2.mul(6)).add(4).div(6);
  const w3 = f3.div(6);
  const w2 = float(1).sub(w0).sub(w1).sub(w3);
  const g0 = w0.add(w1).toVar();
  const g1 = w2.add(w3).toVar();
  const size = vec2(w, h);
  const a = i.sub(0.5).add(w1.div(g0)).div(size).toVar();
  const b = i.add(1.5).add(w3.div(g1)).div(size).toVar();
  const tap = (x, y) => texture(source, vec2(x, y), 0);
  return tap(a.x, a.y).mul(g0.x.mul(g0.y)).add(tap(b.x, a.y).mul(g1.x.mul(g0.y))).add(tap(a.x, b.y).mul(g0.x.mul(g1.y))).add(tap(b.x, b.y).mul(g1.x.mul(g1.y)));
}

/** Up and down along the shore, about -1 to 1: gives the crest in the bay high, low, broken and still clean parts. */
export const unevenAt = (xz) => sin(xz.y.div(12.7).add(xz.x.div(47)).add(1)).mul(0.45)
  .add(sin(xz.y.div(27).sub(xz.x.div(66)).add(4)).mul(0.5)).add(sin(xz.y.div(5.9).add(xz.x.div(31))).mul(0.2));
export const brokenAt = (xz) => smoothstep(-0.2, 0.35, unevenAt(xz).add(smoothstep(-125, -45, xz.x).mul(1.1)));
/** In metres, because without a limit chop, crest and lumps add up to towers of water that the solver does not have. */
export const RISE = 0.9;

export const gridUv = (xz) => xz.sub(vec2(GRID.x0, GRID.z0)).div(vec2(SIZE[0] * GRID.dx, SIZE[1] * GRID.dx)).saturate();

/** All that decides where the drawn surface is, so that vertices, normals and spray agree. */
export function createShape({ dress, chop, sea }) {
  const script = scriptTexture();
  const now = uniform(0);
  const scriptAt = (t) => texture(script, vec2(t.sub(FROM).div(SPAN), 0.5), 0).r;

  const beyond = (xz) => {
    const d = max(0, float(GRID.x0).sub(xz.x));
    const ahead = log(d.mul(0.0062).add(1)).div(0.06);
    const height = mix(1, 0.22, smoothstep(0, 620, d));
    return scriptAt(now.add(ahead)).mul(height).sub(scriptAt(now));
  };

  const level = (xz) => {
    const flow = bicubic(dress.flow, gridUv(xz), SIZE).toVar();
    return vec4(flow.x.add(beyond(xz)), flow.yzw);
  };

  const carried = (xz) => {
    const moved = texture(dress.carry, gridUv(xz), 0).toVar();
    return { a: xz.add(moved.xy), b: xz.add(moved.zw).add(vec2(41.3, 17.9)), moved };
  };
  const phase = dress.mixA;
  const evened = sqrt(phase.mul(phase).add(float(1).sub(phase).pow(2))).reciprocal();
  const along = (source, at, tile, lod = null, shift = vec2(0)) => {
    const read = (q) => (lod ? texture(source, q.add(shift).div(tile), lod) : texture(source, q.add(shift).div(tile)));
    const flowing = mix(read(at.b), read(at.a), at.share ?? phase);
    return at.wall ? mix(flowing, read(at.wall.place), at.wall.share) : flowing;
  };
  // Where the flow has pulled a pattern out to more than about 2 to 1 it looks like combed hair, so there it gives way.
  const unstretched = (xz) => {
    const at = carried(xz);
    const uv = gridUv(xz);
    const [ex, ez] = [vec2(1 / (SIZE[0] * GRID.dx), 0), vec2(0, 1 / (SIZE[1] * GRID.dx))];
    const alongX = texture(dress.carry, uv.add(ex), 0).sub(at.moved).toVar();
    const alongZ = texture(dress.carry, uv.add(ez), 0).sub(at.moved).toVar();
    const trust = (p, q) => {
      const [a, b] = [p.add(vec2(1, 0)), q.add(vec2(0, 1))];
      const area = abs(a.x.mul(b.y).sub(a.y.mul(b.x))).max(0.05);
      return smoothstep(1.75, 1.15, dot(a, a).add(dot(b, b)).div(area.mul(2)));
    };
    const first = trust(alongX.xy, alongZ.xy).add(0.02).mul(phase).toVar();
    const second = trust(alongX.zw, alongZ.zw).add(0.02).mul(float(1).sub(phase)).toVar();
    const sum = first.add(second);
    return { a: at.a, b: at.b, share: first.div(sum).toVar(), trust: sum.mul(1.6).saturate().toVar() };
  };

  // The front runs through the water at about 22 m/s and is as steep as a wall, so a pattern that lies on the water is a new one
  // there in every picture and flickers. On the wall it is laid along the shore and up the height, and rises slowly.
  const wallOf = (xz, level, jump) => {
    const tall = max(0, jump.y.sub(jump.x));
    const part = level.sub(jump.x).div(max(tall, 0.25)).saturate();
    const steep = smoothstep(0.08, 0.4, length(jump.zw)).mul(smoothstep(0.5, 1.5, tall));
    const onFace = smoothstep(0.015, 0.12, part).mul(smoothstep(1.02, 0.86, part));
    return { place: vec2(xz.y, level.sub(now.mul(CLIMB))).toVar(), share: steep.mul(onFace).mul(bayAt(xz.x)).toVar() };
  };
  const paceOf = (xz) => {
    const jump = texture(dress.jump, gridUv(xz), 0).toVar();
    const heading = jump.zw.div(max(length(jump.zw), 0.02)).toVar();
    const [behind, ahead] = [-2, 2].map((metres) => texture(dress.flow, gridUv(xz.add(heading.mul(metres))), 0).toVar());
    const drop = behind.x.sub(max(ahead.x, jump.x)).max(0.4);
    return heading.mul(behind.y.mul(dot(behind.zw, heading)).sub(ahead.y.mul(dot(ahead.zw, heading))).div(drop).clamp(0, 30));
  };

  const calmOf = (depth, fields) => smoothstep(0.1, 2.4, depth).mul(float(1).sub(fields.z).max(0)).mul(float(1).sub(fields.y.mul(0.8)));
  const roughOf = (flow, fields) => {
    const speed = length(flow.zw);
    return min(0.62, speed.mul(mix(0.018, 0.034, fields.y)).add(fields.z.mul(0.3))).mul(smoothstep(0, 0.9, flow.y));
  };

  const surface = (xz, cell) => {
    const uv = gridUv(xz);
    const flow = level(xz).toVar();
    const fields = texture(dress.fields, uv, 0).toVar();
    const at = carried(xz);
    const lod = (tile, pixels) => log2(cell.mul(pixels / tile)).max(0);
    // Held near the plain reading, because the smooth one lifts the foot of a 5 m high front 1 m over the water before it.
    const eta = mix(flow.x, min(flow.x, texture(dress.flow, uv, 0).x.add(0.6)), smoothstep(5, 45, xz.x)).toVar();

    const calm = calmOf(flow.y, fields).toVar();
    sea.textures.forEach((tile, k) => {
      const size = sea.sizes[k];
      eta.addAssign(texture(tile, xz.div(size), lod(size, 256)).x.mul(calm));
    });
    const land = smoothstep(5, 45, xz.x).toVar();
    const rough = roughOf(flow, fields).mul(mix(1, 0.6, land)).toVar();
    const extra = along(chop, at, CHOP_TILE, lod(CHOP_TILE, 1024)).r.mul(evened).mul(rough).toVar();
    extra.addAssign(along(chop, at, CHOP_FINE, lod(CHOP_FINE, 1024)).a.mul(evened).mul(rough).mul(0.3));

    const jump = texture(dress.jump, uv, 0).toVar();
    const amount = min(1, length(jump.zw)).toVar();
    const heading = jump.zw.div(max(amount, 0.02));
    const tall = max(0, jump.y.sub(jump.x)).toVar();
    const part = flow.x.sub(jump.x).div(max(tall, 0.25)).saturate().toVar();
    const uneven = unevenAt(xz).mul(float(1).sub(land)).toVar();
    const broken = brokenAt(xz).toVar();
    const power = min(tall, mix(12, 1.7, land)).mul(smoothstep(0.08, 0.7, amount)).mul(uneven.mul(0.35).add(1)).toVar();
    const climb = vec2(0.31, 0.83).mul(flow.x).mul(land);
    const held = { ...at, wall: wallOf(xz, flow.x, jump) };
    // Turned upside down, because its sharp ridges then become the creases between round heaps of foam.
    const big = along(chop, held, 21, lod(21, 1024).max(4), climb).r.negate().toVar();
    const mid = along(chop, held, 7.7, lod(7.7, 1024).max(3.5), climb).a.negate().toVar();
    const small = along(chop, held, 2.9, lod(2.9, 1024).max(3), climb).r.negate().toVar();
    const crest = smoothstep(0.2, 0.95, part);
    const off = smoothstep(0.02, 0.35, part);
    const lumps = big.mul(0.3).add(mid.mul(0.2)).add(small.mul(0.08)).mul(off).mul(mix(broken.mul(0.9).add(0.1), 0.7, land));
    const push = power.mul(crest.mul(big.mul(0.35).mul(broken).add(0.62)).add(lumps)).min(mix(6, 1.5, land));
    const lift = power.min(3).mul(crest.mul(0.07).add(lumps.mul(0.5))).add(uneven.mul(0.5).mul(crest).mul(smoothstep(1, 3, power)));
    return vec3(xz.x.add(heading.x.mul(push)), eta.add(tanh(extra.add(lift).div(RISE)).mul(RISE)), xz.y.add(heading.y.mul(push)));
  };

  return {
    now, level, carried, unstretched, wallOf, paceOf, along, surface, calmOf, roughOf, beyond,
    update: (time) => { now.value = time; },
  };
}
