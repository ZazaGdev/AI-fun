# The houses fall by real physics, outward with the blast

Helper: sonnet high (judgement in physics and looks, clear steps). The scene is described in `docs/plan.md`. This replaces the falling paths and the poured rubble of `docs/plan-falling.md` (chunks 1 and 2 there); its chunk 0, the true speed, stays.

The owner on 2026-12-27, 04:15: "For the meteor strike, every damage structure kind of comes down at the very same time instead of following the pulse of the meteor. And also a lot of damaged stones and building parts are clipping through each other. So let's make absolute sure that it's hyper realistic and physics are there for every part of the building so that it's much more realistic."

**Both causes, measured by the lead** (script: `scratchpad\phys\measure.mjs`, its method is repeated in the check below):

- *All at once.* The front reaches the first ruined house 0.02 s after the hit, the last 0.34 s after it. `delayOf` in `src/damage/falling.js` then waits by chance and by storey, up to 1.2 s, never by strength or distance: torn houses hit at 0.13, 0.19 and 0.34 s are half gone at 0.77, 0.85 and 0.83 s. The slow motion fades from 0.1 s after the hit, so the whole crossing lasts about 1.2 s for the eye.
- *Through each other.* `fallsOf` gives each part a formula that knows the ground and the standing walls and no other part. Of 20,653 shards, floors and roof plates, taken as boxes, those over 40 cm deep in another: 3.7 % before the hit, 14 % at 0.5 s, 27 % at 1 s, 60 % at rest.

## Goal

1. The collapse runs outward with the front: near houses first, far ones later, and in each house the side toward the hit first. One can see it in real time from views 3 and 5, and clearly in the slow motion.
2. Every falling part is a rigid body: it is pushed by the pressure at its place, falls, hits others, tumbles, piles up and settles with weight. No part goes through another, a standing wall, a car or the ground, in flight or at rest.
3. The motion is worked out once on this PC and saved in a file; the page plays it back as a pure function of `strike.since`, so pause, any pace, restart and `runTo` give the same picture.
4. The file is under 8 MB as served, loading (`start`) no slower than now (13.6 s, limit 15), a picture no slower than now.

## Out of scope

The houses that stand (`stripped`, `cracked`), which parts of a torn house stand (`fate.standsTo`), the cuts of the walls into shards, new shapes, breaking of parts a second time while they fall, cars being thrown, the church and the square, the big cloud, sound, the meteor. The fires (`src/fires`, `docs/plan-fire.md`) wait; only their feet must stand on the new rubble in the end. `../tsunami`, `../media`, any push. Nothing before the hit may look different.

## Files

### Chunk 1: the simulation, and nothing on the page

`@dimforge/rapier3d-simd-compat` (Apache-2.0) as a dev dependency only; it never goes into the page. Read its current docs first.

1. **`scripts/bake-fall.mjs`** with its parts in `scripts/fall/*.mjs`: builds the town in node as `tests/pouring.test.js` does and simulates it. Options: `--house=<id>` for one house alone, `--near=<x,z,r>` for a few, nothing for all; `--out=<file>`. Two runs give the same bytes.
2. **Bodies.** Every piece with `falls` and a `box`, except `glass` (it bursts as now; its frame moves with the shard it sits in). Things fixed to a wall (`on`) are joined to the shard they lie on and come off by their own when the shard is hit hard or turns over; the simplest that looks right is enough. Mass is `piece.mass`; correct masses that are plainly wrong for the size.
   Colliders from the real corners of the piece and not from its box: a convex hull, or several where a hull would fill a corner that is cut out. Shrunk by about 1.5 cm on each side.
   At home many colliders touch or overlap a little (floors go into walls, corners are mitred). First measure how much is left with real shapes. A pair that overlaps at home must not push itself apart in a burst: trim the shapes, or let the two ignore each other until they have come apart, and cap the speed at which overlaps are corrected.
   Friction about 0.7 for masonry, restitution 0.05 or less, a little damping of turning. CCD for small fast parts.
3. **What stands** is fixed: the ground after the hit (`afterGround`), the parts of torn houses that stay, houses that stand, cars (boxes, at `src/cars/ends.js` where they end), trees as thin posts.
4. **Interior.** The heap of a fallen house also holds what was inside it. In place of the 16,200 lumps of rubble over 0.4 m (`rubbleData`), blocks of the same sizes and looks lie on the floors of their house in free places before the hit and fall with it. They are drawn only from the moment the front reaches the house. Leave out as many as do not fit.
5. **The blast.** All numbers from `src/blast/blast.js` (`pressureAt`, `durationAt`, `arrivalAt`, `overAt`, `windAt`), at the part's own distance:
   - Until the front reaches it a body is fixed. The wall that faces the hit gets the reflected pressure (Rankine-Hugoniot, 2 to 8 times), side walls and roof the plain one, the far wall less and later: the wave has to go round and through the house.
   - A wall gives way when the push has moved it by about its thickness: `t = sqrt(2 d m / (P - R))`, `m` the mass of a square metre, `R` some 5 to 15 kPa of strength with chance by patch, so that it breaks in patches. That is some hundredths of a second near the hit and up to 0.3 s far out. It starts with the speed that the impulse per mass gives it, with the drag of the wind behind the front for light parts. Cap it at what looks right (about 25 m/s for masonry).
   - A part that is not pushed out itself is let go when what carries it has gone: a graph of touching parts down to the ground. Floors and upper walls then fall by gravity and by contacts only. No timers by storey.
   - Nothing that has `falls` may be left standing or hanging at the end: what is still held 1.5 s after the front gets let go.
6. **Run** at 1/120 s with enough solver steps, until all sleep or 9 s after the hit; what still moves then is brought to rest. Several houses together, because rubble of neighbours meets in the street.
7. **The file.** Keys of each body, as few as follow the motion within 1.5 cm and 1.5 degrees: time, place, turn (smallest three), and a bit or number that bends the line between two keys as gravity does, so that a free flight needs two keys. About 16 bytes a key. A small header with a sum over the ids, homes and boxes of the pieces it was made for. `src/damage/fall-file.js` (pure) reads it and gives `poseAt(id, since)`, the formula the card repeats in chunk 2.
8. **`scripts/clips.mjs`**: counts parts inside each other at 0, 0.3, 0.6, 1, 2 s and at rest, by the real shapes, over 2, 5, 15 and 40 cm, against each other, the ground and what stands; for the old paths (`placeOf`) and for the new file. Also for each house: when the front comes, when half of its parts have moved 0.3 m, when half have landed.

First one heap and one torn house. Look at them as pictures before going on: a small page or a plain renderer of boxes in the scratchpad is enough. Then a street with six houses. The whole town is the long run: ask the lead before it (say how long it will take, measured from the street).

Lead check after chunk 1

### Chunk 2: the page plays it back

1. The file lies in `public/`, is loaded beside the textures and read without holding up the page.
2. A compute pass works out place and turn of each moving part from its keys, for `strike.since` and `strike.was`, into two buffers; the vertex stages of the solid, glass and sign materials read these where `fallNodes` in `src/city/pieces.js` stands now. Only when the time has changed. `src/city/pieces.js` must fall back to nothing moving when the file's sum does not match, and the checks must say so loudly.
3. The blocks of the interior are drawn as the lumps were, from the same buffers.
4. `src/damage/falling.js` and its path buffer go, with their tests; new tests take over their promises (all parts have a path, home before the front, still at the end, nothing in the air at rest).
5. `src/event/script.js`, `paceAt`: the slow motion holds until the front has passed the last ruin (0.35 s after the hit) and then eases back to the chosen pace until about 1.2 s. How slow is judged by eye: the crossing should take 2 to 3 s for the viewer.

### Chunk 3: the gravel under and between

1. The skin of the heap (`createHeapMaterial`) becomes gravel that fills the hollows: never above the underside of the parts that lie over it by more than a few centimetres, worked out in the bake from the state at rest and saved with it. It grows as now, in the time in which the parts round it land, and never lifts a part.
2. Lumps under 0.4 m start where parts break or land and come to lie on what is really there (looked up in the state at rest from above), not inside a part. What cannot find a place is left out.
3. Whatever asks for the height of the rubble follows: the camera (`liftAt`), `src/cars/ends.js`, `src/fires/places.js`, `src/blast/thrown.js`, `src/materials/dusted.js`.

Lead check after chunk 3

## Verification

- `npx vitest run --maxWorkers=4`. New tests, each seen to fail once: the file fits the town (sum); every part that falls has keys, stands at home until its front and is still at the end; none is in the air at rest; in each house the parts toward the hit move first; the time at which half of a house has moved grows with its distance (rank correlation over 0.9); at rest and at the five moments parts over 5 cm deep in another stay under the share the lead sets after chunk 1 (aim: under 2 % and none over 15 cm that were not so at home); two bakes of one house give the same bytes.
- `node scripts/clips.mjs`: old and new numbers side by side, in the Outcome.
- Page checks `METEOR_PORT=5211 node scripts/check.mjs --only=...`: start, firstHit, pause, pace, restart, still, again, slow, falling (places read back from the card against `poseAt`), then all others, in runs under ten minutes.
- Strips: twelve pictures over the crossing from views 3 and 5 and from a street, with and without dust: one sees the collapse run outward. Near strips of a heap, a torn house, and rubble at rest at 5 m: no part inside another.
- Picture time and loading against the build of b4689d2, in turns.

## Risks

- 33,000 parts and up to 16,000 blocks: one thread, some hundred steps a second at best for one house. If the whole town takes over half an hour, bake it in groups of houses that lie within reach of each other.
- Thin plates (12 to 25 cm) at 25 m/s move 20 cm in a step: without CCD they pass through each other.
- Piles jitter: sleep early, and bring to rest softly.
- A house pushed by true numbers may look less like a collapse than like a spray. The numbers may be bent by eye within a factor of two, written down.
- Too many keys: loosen the tolerance for parts that are covered or far from every road before anything else.
- `surfaceAt`, cars or the layout change later: the sum must catch it, and the bake must be one command.
- Heaps may become lower than the old ones, which were drawn 1.2 to 2.8 m high on average. That is right if the volume says so.

## Chunks

1 to 3 above. Stage 1 is chunk 1, stage 2 is chunks 2 and 3. The fires follow after stage 2 (`plan-fire.md`).

## Outcome

### Chunk 1, first part (2026-12-27): the simulation runs for one house; not finished

Built: `scripts/fall/` (town, hulls, scene, overlap, trim, support, blast, simulate) and Rapier 0.21 as a dev
dependency. Nothing on the page changed. Missing: `scripts/bake-fall.mjs`, the key file, `fall-file.js`, its tests,
`scripts/clips.mjs`, the street of six houses.

Overlap at home (houses 4 and 1 together, bodies with real shapes): 311 pairs; parts over 2 / 5 / 15 / 40 cm in
another 26.9 / 22.7 / 18.0 / 0.2 %. Shrunk colliders: 224 pairs, 24.5 / 23.1 / 13.8 / 0.2 %. Taken as boxes the lead
had 3.7 % over 40 cm. Most left over: pitched roofs on wall tops, columns in walls and floors. Up to 8 cm is cut off
both shapes; 166 pairs (house 4) and 122 (house 1) still meet and ignore each other until apart.

Runs (one thread): house 4 (heap, 5 floors, 990 parts and blocks) 12.7 s for 9 s; house 1 (torn, timber, 382) 3.5 s.
By the pictures, house 4 comes down as a collapse, the side toward the hit first, and lies still by about 6 s.

Differences from the plan and what still looks wrong:

- No `sleep()`: a body put to sleep by hand later fell through the ground. Slow bodies are made fixed instead.
- Of house 4's walls, those along the blast stand until about 1.5 s: the floors stop them going inward.
- Ground-floor blocks of a house whose floor lies under the terrain are never let go (61 of 196 in house 4).
  In house 1, 148 of 382 never move; not looked into.
- Some blocks find no free place (174 of 523 in houses 4 and 1).
- The sheet of house 1 has not been looked at.
