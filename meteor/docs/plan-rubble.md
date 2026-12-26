# Rubble, part A of chunk 3a-1: fast, and like rubble

Helper: sonnet high (judgement in looks, and a new way to draw the pieces). The whole scene is described in `docs/plan.md`; of that file only "The numbers of the strike" and
"Chunk 3a-1" matter here.

State at 47b4d2f, stills at 187 s looked at by the lead: the brown pits are gone, mounds of rubble lie in their place, and from the air they already read as a ruined town. Up close they do not hold:

- **Straw.** The skin's picture is laid on from straight above (`uv = p.xz` in `materials/rubble.js`), so on every steep side its pieces are drawn out into long upright fibres: under the door of a torn house, on
  the banks inland, on each cone.
- **Graves.** The mounds are smooth humps with sides of 60 degrees and more. Rubble does not stand steeper than about 38 degrees, and what one sees of it is not a smooth skin but hundreds of angular pieces lying in each other.
- **Carved boxes.** Pieces of wall over about 1.5 m are smooth pink, green or yellow boxes with black strokes in them like wood grain: their texture is sheared by the place in the world, and its relief is far too strong.
- **Too slow and too heavy.** 3.96 of 4.0 million corners; the debris picture is worked out while loading (300 to 600 ms); pieces are written corner by corner.

## Goal

At 3 m from the eye, at 30 m and from the air it reads as broken houses: chunks of masonry with brick in their breaks, single bricks, slabs that lean on each other, tiles, beams, and between them grit and plaster dust.
Writing time of town and rubble together at most 0.4 s over the version before the rubble, corners at most 3.8 million.

## Out of scope

Walls, break lines, fates, furniture (all of that is part B). Smoke, sky, fall, crater, sound. Nothing before the hit may look different.

## Files

1. **`src/damage/rubble.js`, the shape.** After all houses are on the lattice, hold the slope of the *top* (ground plus rubble) to about 0.78, uneven between 0.65 and 0.9 by place, with a lower envelope:
   `top[k] = min(top[k], top[n] + slope * distance)` in one pass forward and one back over the eight neighbours, twice, only where rubble lies. Not across the line of a wall that stands over 1 m there, or the rubble
   would drain away from inside a room that still stands. Fewer and broader humps; unevenness comes from plates, steps and hollows. `mostFor` stays the most. If houses lose much volume by it, spread the foot, do not raise the top.
2. **`src/damage/rubble-mesh.js`, `debris.js`, the pieces as instances.** One small table of shapes on the card (corner places and face normals by shape and variant, as a uniform array or a small storage buffer), one unit
   geometry for pieces of 8 corners and one for the slabs of 12, and per piece: place, turn (quaternion), size, colour, paint, arrival, sink, look. One mesh per block of 80 m and geometry, so that blocks out of sight are not
   drawn; small pieces cast no shadow. The rise by the exact time works as now, `positionPrevious` included. With the room this gives: about three times as many pieces, most of them 0.15 to 0.6 m, in nests of 3 to 12 that share a
   material and lean on each other, denser at the foot of standing walls and on crests, thin at the edge of a mound. At most 40 draw calls for all rubble.
3. **`src/materials/debris-map.js`, the picture made once by a script.** `scripts/bake-debris.mjs`, plain Node, writes through ffmpeg into `public/textures/`: at most 700 KB together, 1024 x 1024, still 3.2 m wide and tiling. No alpha channel,
   because a browser may multiply colours by it: three pictures (kinds; slope x, slope z, tone; height, openness). Without the load on the start it can be better than now: bevelled edges, each piece tilted its own way, chunks in four
   sizes from 3 to 40 cm, whole and half bricks, very few thin sticks, gaps with dark depth. List them in `docs/CREDITS.md` as own work. Load them side by side with the library, with the same clear sentence when a file is missing.
4. **`src/materials/rubble.js`, the look.** Skin laid on from three sides by the normal with a narrow blend (or two, by the larger ones), so that a steep side shows pieces and no fibres; the bend of the normal must fit the side it came from.
   Materials in patches of 1 to 2.5 m (brick here, plaster and concrete there, timber in a third place) instead of an even mix. From about 60 m on less contrast between single pieces and more between patches, so that far mounds
   are no pale speckle. Pieces: texture from the piece's own places only, in metres, with a shift per piece and no share of the world's place; plaster relief as weak as on the walls; broken edges a little lighter; the
   thin core side of a slab in brick or concrete.

Look up three.js 0.188 in `node_modules/three` and in Context7 (`/mrdoob/three.js`), not from memory. How the town's other herds of equal things are drawn: `src/city/plants.js`, `src/city/ejecta.js`.

## Chunks

State on 2026-12-26: files 1 to 3 are built (119be5d, 9ff2912, 9df923c, tests cd27788). File 4 and the loading of the baked pictures are written and not committed, in `src/city/city.js`, `src/damage/rubble-mesh.js`, `src/main.js`, `src/materials/debris-map.js`, `library.js` and `rubble.js`;
no browser has run them. What is left is split by whether it needs the graphics card. `P` is the scratch folder named in the hand-off.

### Chunk 1: speed, and how the pieces lie (Node only, no browser, no graphics card)

Measured by the lead: `rubbleData` takes 600 to 720 ms cold in Node, of it `createRubble` 297 and `lumpsOf` 291, for 45317 pieces. The largest shares by the profile: garbage collection 112, `corner` in `skins` 77, `settle` 75, `noise2` 58, `lay` 52.

1. **Writing time under 400 ms** cold, the middle one of five runs of `node P/bench.mjs` (its number `rubble ms`). Ways, best first: a `top` in `createRubble` that reads the lattice itself, without `across` and a function handed in; no short lists made and taken apart in the hot paths of
   `settle`, `turnOf`, `times`, `through` and `lay`; typed arrays of a known size in `skins`, and the slope read from the lattice; fewer nests, down to about 36000 pieces, the thin edges first. The heap keeps its shape: `high` may not change by one bit.
2. **Boards lie, they do not stand.** In timber houses many boards of 1 to 3 m stand almost upright (`out` in `turnOf`, then `lean` and `toward` on top of it). Of all pieces of shape `board` with a longest side over 1 m at most one in ten may be steeper than 30 degrees against the level,
   and none steeper than 50, measured on the final turn. Most lie within some 12 degrees of the slope and across each other. That takes a limit on the final turn, not only smaller random numbers.
3. **Sizes like real rubble.** `between` spreads sizes evenly, so lumps look like equal cubes. For `chunk`, `block`, `stone`, `grit`, `shard` and `redShard`: many small and few large (a power of about 2.2 on the random number, the upper end of the range up by a fifth), and the three sides less alike.
   In timber houses fewer nests led by boards and beams (0.38 and 0.12 down to about 0.27 and 0.08), the rest to tiles, plates and broken masonry of the base.

Tests, in `tests/rubble.test.js`: the two limits on boards; for `grit` and `block` the middle size lies under 0.45 of the way through the range. Each is seen to fail once on the old code. No time limit as a test, because it would fail on a busy PC. The tests that are there now stay as they are.
Commit `debris.js`, `rubble.js` and the tests. `rubble-mesh.js` also holds a part of the change that no browser has run: leave it uncommitted with the other five files, whatever this chunk changed in it.

Lead check after chunk 1

### Chunk 2: the look, then all checks (needs the graphics card)

Starts only after the lead says that the card is free. Get the new material to run, commit the six files, then at most three rounds at full size against the four faults at the top and these: grit like equal golden cubes (texture and colour of `LOOKS.grain`), skin like flat confetti,
skin behind a doorway drawn out into upright strips. Then everything under Verification, and the Outcome with what departs from this plan: blocks 96 m instead of 80, lattice 0.6 m, small pieces hidden past 110 m.

## Verification

- `tests/rubble.test.js`, new: height never negative nor above `mostFor`; slope of the top at most 0.95 between neighbours where no standing wall lies between; volume of each house 0.5 to 1.3 of the share that `rubbleOf` aims at; zero more
  than `SPILL` from every house; no piece hovers (its lowest corner is under the top at that place) and none is buried whole; two runs give the same. Each test must be seen to fail once on purpose.
- `npx vitest run` passes in full.
- Writing time and corners by the bench script named in the hand-off, old and new three times each, in turns.
- `npm run check` in full, in four parts, at most four side by side (`node scripts/check.mjs --only=...`), each with its own `METEOR_PORT` from 5211 to 5214. Never port 5210: the owner's build runs there. No part may be left out; a part
  that did not run is reported as not run.
- Before the hit: views 1, 2 and 3 at 0 s against the pictures named in the hand-off, average difference under 0.5 of 255.
- Restart: view 5 at 1.0 s after the hit is the same picture after a restart (under 0.5 of 255).
- Picture time at 1920 x 1080 at 187 s in the spots ring, h63 and t3, against the served build before the torn walls, in turns: at most 1.5 ms more. Say what else ran on the card.
- Stills at 187 s from t3, c1, c2, h63, lane2, t98 and ring, and one from view 5 at 1 s after the hit, each **opened in full size** and in crops at three places, and judged against the four faults above. Fix what is still wrong, write down honestly what stays.

## Risks

- Instances and `positionPrevious`: a wrong place in the picture before smears the rise. Look at a strip of six pictures 1/30 s apart from 0.5 s after the hit.
- The slope limit beside standing walls: rubble must not drop away from inside a torn room, nor stand as a cliff behind a wall that is only a stump.
- Three sides cost texture reads: at most 14 per pixel; and a shader with more than 16 samplers does not build, so put the pictures into one array.
- Normals of pieces that are scaled unevenly: divide by the size before turning them.

## Outcome

Built 2026-12-26, up to 4ac836a. Both chunks are in; three checks are not met (restart picture, picture time, writing time not measured cleanly).

**Built.** A heap that holds its slope, pieces drawn as instances (37,920, four shapes of table, 39 draws), three baked pictures on the skin from three sides. Added at the end: `src/damage/bend.js` moves the two rows of lattice
nodes beside a standing wall into the wall's thickness, because the 0.6 m lattice could not step from a full room to an empty street inside 0.25 m and the skin came through the face of the wall. `top`, `ground` and `heightAt`
read the same bent triangles. Concrete houses have 2.5 times as many large pieces lying alone (new floor and wall panels of 1.4 to 2.8 m, bars by some).

**Departures.** Blocks of 96 m, not 80. Lattice 0.6 m. Small pieces hidden past 110 m. 16 texture reads with the shared ones, not 14. The slope test leaves out the nodes moved into walls (they are no longer on the regular
lattice; new tests look beside the walls). No tongue of rubble in doorways: the places of the doors are not at hand outside `buildings.js`.

**Checks.**
- `npx vitest run`: 120 of 120 pass. `npm run check`: all 16 checks pass, in four parts side by side; ready after 13.1 s, first hit 35 ms.
- Before the hit, views 1 to 3 against the old site: 0.22, 0.29, 0.33 of 255. Pass.
- Restart, view 5 at 1.0 s: 0.517 of 255 between the first run and the run after a restart. **Over 0.5.** The old site without rubble gives 0.509, and two runs that both follow a restart give 0.33.
- Strip of six from 0.5 s after the hit: the heap comes out of the ground without smears or jumps.
- Start, three times each in turns: old site 10.3 s, new 11.7 s. A fresh build of the old site's commit (3f64e79) gives 11.1 s against 11.6 s, so about 0.5 s is the rubble (its data 0.33 s in the browser). The kept old
  site is 25 KB smaller than a fresh build of that commit and starts 1 s sooner; why was not found.
- Picture time at 187 s, 1920 x 1080, middle of four in turns, old to new: t3 13.7 to 16.0 ms, h63 13.7 to 15.6, ring 15.8 to 17.6. **1.9 to 2.3 ms more, limit 1.5.** The PC is shared, so the numbers are not final.
- Writing time: **not measured cleanly.** Five runs of `bench.mjs` gave 849 to 1409 ms with the processor at 93 to 100 % from other sessions' tests. In Node, nine runs each in turns under less load: 560 ms without the bend of
  the lattice, 595 ms with it (middle values). Corners 3.60 million (limit 3.8).

**What still looks wrong.**
- Up close the skin reads as flat shards laid on each other more than as chunks of masonry, with large pale plates in the foreground of t3.
- Heaps of concrete houses are still mostly one grey. The large slabs are smooth clean boxes, a few have an end in the air, and the bars hardly show.
- In a doorway the rubble inside ends in an upright face within the wall's thickness.
- The edge of a heap against the street is a sharp jagged line with little strewn beyond it.
- Stumps under 1 m look like boxes stuck into the heap, and trees and posts stand through it.
