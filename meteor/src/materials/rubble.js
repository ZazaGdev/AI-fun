import { MeshStandardNodeMaterial, Vector4 } from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, clamp, cos, cross, dFdx, dFdy, dot, exp, float, fract, instanceIndex, instancedArray, int, max, mix, normalLocal, normalize, positionGeometry, positionPrevious, select, sin, smoothstep, step, texture, transformNormalToView, uint, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { GRAVITY } from '../blast/jets.js';
import { SETTLE } from '../city/pieces.js';
import { LOOKS, PAINTED } from '../damage/debris.js';
import { BREAKS_OFF, LUMP_STRIDE } from '../damage/pouring.js';
import { CORNERS } from '../damage/shapes.js';
import { dusted } from './dusted.js';
import { DEBRIS_WIDE, HEIGHTS, KINDS, SLOPES } from './debris-map.js';
import { lampLight } from './lamplight.js';
import { BRICK, CONCRETE, PLANKS, PLASTER } from './library.js';

const PALE = vec3(0.34, 0.29, 0.225);
const TIMBER = vec3(0.22, 0.14, 0.07);
const GREY = vec3(0.29, 0.275, 0.245);
const CHALK = vec3(0.47, 0.43, 0.35);
// Paler than the street's dust, or fresh rubble is one tone with the street.
const DUST = vec3(0.45, 0.4, 0.32);
const DULL_BRICK = vec3(0.2, 0.15, 0.115);
const THIRD = vec3(1 / 3);

// By the exact time, so that pause, pace, restart and jumps need nothing of their own. Returns how much has grown.
function growing(material, { strike }) {
  const grow = attribute('grow', 'vec3');
  const share = (since) => smoothstep(grow.x, grow.x.add(grow.y), since);
  const at = (since) => vec3(positionGeometry.x, mix(grow.z, positionGeometry.y, share(since)), positionGeometry.z);
  material.positionNode = Fn((_, builder) => {
    if (builder.needsPreviousData()) positionPrevious.assign(at(strike.was));
    return at(strike.since);
  })();
  return share(strike.since);
}

const spun = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

// The card's copy of lumpAt in damage/pouring.js, as a way from where the lump comes to rest and a turn about its
// middle: a change to either has to be made in both, and the page check `falling` reads the one against the other.
function lumpPath(drag, hop, speed, spin, since) {
  const go = speed.w, land = spin.w;
  const long = max(1e-3, land.sub(go));
  const tau = clamp(since.sub(go), 0, long);
  const r = clamp(since.sub(land).div(SETTLE), 0, 1);
  const rest = float(1).sub(r);
  const wayOf = (t) => float(1).sub(exp(drag.mul(t).negate())).div(drag);
  const short = wayOf(tau).sub(wayOf(long));
  const flat = short.sub(exp(drag.mul(long).negate()).mul(SETTLE / 3).mul(rest.mul(rest).mul(rest)));
  const fall = float(GRAVITY).div(drag);
  const up = speed.y.add(fall).mul(short).sub(fall.mul(tau.sub(long))).add(hop.mul(4).mul(r).mul(rest));
  const u = tau.div(long);
  const total = spin.xyz.length();
  const angle = total.mul(float(1).sub(u.mul(u.mul(0.65).add(0.35)).mul(0.85))).mul(float(1).sub(smoothstep(0, 1, r)));
  return {
    offset: vec3(speed.x.mul(flat), up, speed.z.mul(flat)),
    turn: vec4(spin.xyz.mul(sin(angle.div(2)).div(max(1e-6, total))), cos(angle.div(2))),
  };
}

/** Only for the page check: where the card puts the lumps of `rows` at `since`, eight numbers a lump as lumpAt gives seven. */
export async function cardLumps(renderer, rows, since) {
  const count = rows.length / LUMP_STRIDE;
  const given = instancedArray(rows, 'vec4');
  const got = instancedArray(count * 2, 'vec4');
  renderer.compute(Fn(() => {
    const k = instanceIndex.mul(LUMP_STRIDE / 4);
    const [place, tint, coat, speed, spin] = [0, 3, 4, 5, 6].map((n) => given.element(k.add(n)));
    const way = lumpPath(tint.w, coat.w, speed, spin, float(since));
    got.element(instanceIndex.mul(2)).assign(vec4(place.xyz.add(way.offset), select(float(since).greaterThanEqual(speed.w), 1, 0)));
    got.element(instanceIndex.mul(2).add(1)).assign(way.turn);
  })().compute(count));
  return new Float32Array(await renderer.getArrayBufferAsync(got.value));
}

function lit(material, fields, { p, color, normal, ao, rough }) {
  // Less dust than the street takes, or the heap is one grey blanket and no rubble.
  const got = dusted(fields, { p, n: normal, color, rough, hold: 0.3 });
  material.colorNode = got.color;
  material.roughnessNode = got.rough.clamp(0.06, 1);
  material.metalnessNode = float(0);
  material.aoNode = ao;
  material.normalNode = transformNormalToView(normal);
  material.emissiveNode = got.color.mul(lampLight(fields, p, normal).irradiance).mul(ao);
}

// The picture of fine rubble laid on from above and from both sides, because laid on from above alone a steep side draws
// its pieces out into long fibres.
export function createHeapMaterial(fields, debris) {
  const material = new MeshStandardNodeMaterial();
  const { chop } = fields;
  const grown = growing(material, fields);
  const p = varying(positionGeometry);
  // Flat as long as it has not grown, or a slope that is not there yet would catch the light.
  const n = normalize(varying(attribute('normal', 'vec3').mul(vec3(grown, 1, grown)))).toVar();
  const core = varying(attribute('core', 'vec3'));
  const paint = varying(attribute('paint', 'vec3'));

  // The second from above is turned and larger, so that the eye finds no repeat.
  const at = [
    p.xz.div(DEBRIS_WIDE),
    vec2(p.x.mul(0.8).sub(p.z.mul(0.6)), p.x.mul(0.6).add(p.z.mul(0.8))).div(DEBRIS_WIDE * 1.73).add(0.37),
    p.zy.div(DEBRIS_WIDE),
    p.xy.div(DEBRIS_WIDE).add(0.5),
  ].map((uv) => uv.toVar());
  // Taken before the choice below, because the step in place from one of the four to the next would pick a coarse level.
  const along = at.map((uv) => dFdx(uv).toVar());
  const down = at.map((uv) => dFdy(uv).toVar());
  const heights = at.map((uv) => texture(debris, uv).depth(int(HEIGHTS)).toVar());

  const patches = texture(chop, p.xz.div(7.3)).toVar();
  // The higher piece wins outright and nothing is blended, or two sides show through each other and no edge is left.
  const turned = heights[1].x.add(patches.a.mul(0.12)).sub(0.04).greaterThan(heights[0].x).toVar();
  // By the triangle and not by the stored normal, which says flat on a summit and at the buried foot of a heap and
  // drew the picture out into long strips there.
  const flank = normalize(cross(dFdx(p), dFdy(p))).toVar();
  const share = abs(flank).pow(vec3(7)).toVar();
  const weighed = vec3(share.y, share.x, share.z).mul(vec3(select(turned, heights[1].x, heights[0].x), heights[2].x, heights[3].x).add(0.3)).toVar();
  const above = weighed.x.greaterThanEqual(max(weighed.y, weighed.z)).toVar();
  const sideX = weighed.y.greaterThan(weighed.z).toVar();
  const chosen = ([a, b, c, d]) => select(above, select(turned, b, a), select(sideX, c, d));
  const [uv, gx, gy] = [chosen(at).toVar(), chosen(along).toVar(), chosen(down).toVar()];
  const read = (layer) => texture(debris, uv).depth(int(layer)).grad(gx, gy).toVar();
  const kinds = read(KINDS);
  const slopes = read(SLOPES);
  const taken = chosen(heights).toVar();
  const [high, open, lot] = [taken.x, taken.y, taken.z];

  // From further off less between one piece and the next and more between the patches, or far mounds are pale speckle.
  const away = p.sub(cameraPosition).length();
  const far = smoothstep(35, 110, away).toVar();
  const tone = mix(slopes.z.mul(1.6), float(0.95), far.mul(0.7));
  const own = mix(lot, float(0.5), far);

  const bricks = smoothstep(-0.12, 0.12, patches.r).toVar();
  const timbers = smoothstep(0.22, 0.34, patches.a).toVar();
  const broken = mix(core, DULL_BRICK, 0.12);
  const mortar = mix(mix(mix(GREY, PALE, own), CHALK.mul(0.85), smoothstep(0.75, 0.9, own)), broken, bricks.mul(0.25));
  const masonry = mix(mix(GREY.mul(0.8), PALE, own), broken.mul(own.mul(0.6).add(0.8)), bricks);
  const plaster = mix(mix(paint, CHALK, 0.3).mul(own.mul(0.4).add(0.9)), CHALK, smoothstep(0.55, 0.65, own).mul(float(1).sub(bricks.mul(0.6))));
  const timber = TIMBER.mul(own.mul(0.9).add(0.55));
  const rest = float(1).sub(kinds.r).sub(kinds.g).sub(kinds.b).max(0);
  let color = masonry.mul(kinds.r).add(plaster.mul(kinds.g)).add(timber.mul(kinds.b)).add(mortar.mul(rest));
  color = mix(color, timber, timbers.mul(smoothstep(0.55, 0.3, own)).mul(0.85));
  color = mix(color, color.mul(broken.mul(1.4).add(0.55)), bricks.mul(rest).mul(0.45));
  const broad = texture(chop, p.xz.div(29).add(0.2)).a;
  color = color.mul(tone).mul(broad.mul(0.2).add(1).add(patches.r.mul(far).mul(0.3))).toVar();

  const slope = slopes.xy.sub(0.5).mul(3).toVar();
  const [a, b] = [slope.x, slope.y];
  const fromAbove = select(turned, vec3(a.mul(0.8).add(b.mul(0.6)), 0, b.mul(0.8).sub(a.mul(0.6))), vec3(a, 0, b));
  const rise = select(above, fromAbove, select(sideX, vec3(0, b, a), vec3(a, b, 0))).toVar();

  // Dust laid on evenly reads as paint: the steep flanks of a broken piece shed it and the hollows fill.
  const grain = texture(chop, p.xz.add(p.y.mul(0.7)).div(0.53)).toVar();
  const level = smoothstep(1.3, 0.15, rise.length()).mul(smoothstep(0.55, 0.95, n.y).mul(0.6).add(0.4));
  const drift = smoothstep(-0.35, 0.55, patches.a.add(grain.a.mul(0.7)).add(float(0.5).sub(high)));
  const laid = drift.mul(level.mul(0.75).add(0.25)).toVar();
  const dust = DUST.mul(broad.mul(0.2).add(1).add(grain.r.mul(0.35))).toVar();
  color = mix(color, dust, laid.mul(0.55).add(far.mul(0.08))).toVar();
  // In patches the dust lies so deep that only the larger chunks stand out of it, or all is chunk on chunk of one size.
  const sand = smoothstep(0.25, -0.3, patches.a.add(grain.a.mul(0.12))).mul(0.52).toVar();
  const buried = smoothstep(sand.add(0.03), sand.sub(0.05), high).mul(smoothstep(0.5, 0.85, n.y)).toVar();
  color = mix(color, mix(dust, broken.mul(1.2), bricks.mul(0.18)).mul(0.92), buried.mul(0.92)).toVar();
  // Far off the single pieces are gone, so the patches carry what the houses were made of.
  color = color.mul(mix(vec3(1), mix(vec3(0.9, 0.93, 0.97), vec3(1.14, 0.9, 0.76), bricks), far.mul(0.8))).toVar();

  const close = smoothstep(130, 25, away);
  const relief = mix(float(1.15), float(0.65), laid).mul(close.mul(0.65).add(0.35)).mul(buried.oneMinus());
  const crumbs = vec3(grain.r, 0, grain.a).mul(buried.mul(0.2).add(0.14)).mul(close);
  const bent = normalize(n.sub(rise.mul(relief)).add(crumbs)).toVar();
  // Dark between the chunks, which is what gives the flat skin its depth.
  const gap = smoothstep(0.12, 0.82, open).mul(smoothstep(0.05, 0.4, high).mul(0.3).add(0.7)).toVar();
  const deep = mix(mix(gap, float(0.92), buried), float(0.85), far.mul(0.6)).toVar();
  lit(material, fields, { p, color: color.mul(deep.mul(0.75).add(0.25)), normal: bent, ao: deep.mul(0.8).add(0.2), rough: float(0.97) });
  return material;
}

const lumpMotion = ({ strike }, [tint, coat, speed, spin]) => (before) => {
  const since = before ? strike.was : strike.since;
  const path = lumpPath(tint.w, coat.w, speed, spin, since);
  return {
    turn: (v) => spun(path.turn, v), whole: smoothstep(0, BREAKS_OFF, since.sub(speed.w)), offset: path.offset,
    seen: since.greaterThanEqual(speed.w),
  };
};

const blockMotion = ({ strike }, [tint, coat], poses) => (before) => {
  const pose = (before ? poses.was : poses.now)(uint(tint.w.add(0.5)));
  return { turn: (v) => spun(pose.turn, v), whole: float(1), offset: pose.way, seen: (before ? strike.was : strike.since).greaterThanEqual(coat.w) };
};

/** The lumps of the rubble, or with `poses` of the baked fall the blocks of the insides. */
export function createPieceMaterial(fields, library, table, poses = null) {
  const material = new MeshStandardNodeMaterial();
  const { chop } = fields;
  const shapes = uniformArray(Array.from({ length: table.length / 4 }, (_, i) => new Vector4().fromArray(table, i * 4)), 'vec4');
  const means = uniformArray(library.means.map(([r, g, b]) => new Vector4(r, g, b, 0)), 'vec4');
  const [place, turn, size, tint, coat, speed, spin] = (poses ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5, 6]).map((i) => attribute(`row${i}`, 'vec4'));
  const turned = (v) => spun(turn, v);
  const row = int(place.w.add(0.5));
  const local = shapes.element(row.add(int(positionGeometry.x))).xyz.mul(size.xyz);
  // Divided by the size before it is turned, or a face of a stretched piece would be lit as if it lay otherwise.
  const own = normalize(shapes.element(row.add(int(positionGeometry.y)).add(CORNERS)).xyz.div(size.xyz));
  const lies = turned(local);
  const motion = poses ? blockMotion(fields, [tint, coat], poses) : lumpMotion(fields, [tint, coat, speed, spin]);
  const now = motion(false);
  const thrown = now.turn;
  const world = place.xyz.add(thrown(lies).mul(now.whole)).add(now.offset);
  material.positionNode = Fn((_, builder) => {
    if (builder.needsPreviousData()) {
      const was = motion(true);
      positionPrevious.assign(select(was.seen, place.xyz.add(was.turn(lies).mul(was.whole)).add(was.offset), vec3(0, -900, 0)));
    }
    normalLocal.assign(thrown(turned(own)));
    return select(now.seen, world, vec3(0, -900, 0));
  })();

  const up = abs(own.y).greaterThanEqual(max(abs(own.x), abs(own.z)));
  const side = abs(own.x).greaterThan(abs(own.z));
  const flat = select(up, local.xz, select(side, local.zy, local.xy));
  const along = select(up, vec3(1, 0, 0), select(side, vec3(0, 0, 1), vec3(1, 0, 0)));
  const across = select(up, vec3(0, 0, 1), vec3(0, 1, 0));
  const code = int(size.w.add(0.5));
  const wood = code.mod(PAINTED).equal(LOOKS.wood);
  // The boards of the picture stand upright, so their length has to be laid along v.
  const uv = varying(select(wood, flat.yx, flat).add(fract(turn.xz.mul(37.1).add(size.xz.mul(11.3))).mul(3)));
  const tangent = normalize(varying(thrown(turned(select(wood, across, along)))));
  const bitangent = normalize(varying(thrown(turned(select(wood, along, across)))));
  // In one, because a vertex stage hands on 16 values at most.
  const marks = varying(vec3(float(code), positionGeometry.z, local.y.div(size.y)));
  const [look, outer, high] = [marks.x, marks.y, marks.z];
  const color = varying(tint.xyz);
  const paint = varying(coat.xyz);
  const p = varying(world);
  // Where it comes to lie, or the dirt on it would slide over it while it flies.
  const still = varying(place.xyz.add(lies));
  const n = normalize(varying(thrown(turned(own)))).toVar();

  const kind = int(look.add(0.5)).toVar();
  const stuff = kind.mod(PAINTED).toVar();
  const face = step(float(PAINTED).sub(0.5), look).mul(step(0.5, outer)).toVar();
  const patches = texture(chop, uv.div(1.9)).toVar();
  // Plaster came off in patches and shows the brick under it.
  const bare = smoothstep(0.12, 0.2, patches.r.add(patches.a.mul(0.4)).sub(0.25)).mul(face).toVar();
  const plastered = face.mul(float(1).sub(bare)).toVar();
  const masonry = stuff.equal(LOOKS.masonry).or(bare.greaterThan(0.5));
  const layer = select(plastered.greaterThan(0.5), int(PLASTER), select(masonry, int(BRICK), select(stuff.equal(LOOKS.grain), int(CONCRETE), select(stuff.equal(LOOKS.wood), int(PLANKS), int(PLASTER))))).toVar();
  const metres = select(masonry.and(plastered.lessThan(0.5)), float(1.9), select(stuff.equal(LOOKS.wood), float(1.8), float(1.4)));
  const tex = library.layer(layer, uv, metres);
  const grain = tex.color.div(means.element(layer).xyz).toVar();
  // Only light and dark of the picture: its colours turn a small lump into a speckled gem.
  const shade = dot(grain, THIRD).toVar();
  // The wall picture's orange is too strong on a broken piece, which is matt with mortar dust.
  const fired = mix(tex.color, vec3(dot(tex.color, THIRD)), 0.4).mul(select(bare.greaterThan(0.5), vec3(1), color)).mul(0.95);
  const toned = color.mul(select(stuff.equal(LOOKS.wood), grain.mul(0.8).add(0.2), vec3(shade.mul(0.45).add(0.55))));
  // Fresh breaks are paler than what the weather had.
  const surface = mix(select(masonry, fired, toned),mix(paint, CHALK, 0.35).mul(shade.mul(0.6).add(0.4)), plastered).mul(float(1).add(float(1).sub(outer).mul(0.08))).toVar();
  const dirt = texture(chop, still.xz.div(1.7).add(still.y.mul(0.31))).toVar();
  const drift = smoothstep(-0.35, 0.45, dirt.r.add(dirt.a.mul(0.4)));
  const laid = smoothstep(0.35, 0.95, n.y).mul(drift.mul(0.5).add(0.32)).add(drift.mul(0.15)).add(0.16).toVar();
  const dusty = mix(surface, DUST.mul(dirt.a.mul(0.3).add(1)), laid);
  const weak = float(1).sub(laid).mul(select(plastered.greaterThan(0.5), float(0.5), float(0.9)));
  const away = p.sub(cameraPosition).length();
  const bent = normalize(n.add(tangent.mul(tex.slope.x).add(bitangent.mul(tex.slope.y)).mul(weak).mul(smoothstep(90, 25, away)))).toVar();
  // Dark where a piece meets the heap, or it looks set on top of it.
  const ao = mix(float(0.6), float(1), smoothstep(-0.45, 0.25, high)).mul(mix(float(0.75), float(1), smoothstep(-0.4, 0.6, n.y))).mul(mix(float(1), tex.ao, 0.6));
  lit(material, fields, { p, color: dusty, normal: bent, ao, rough: float(0.93) });
  return material;
}
