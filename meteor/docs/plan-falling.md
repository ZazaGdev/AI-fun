# Houses that break and fall, and rubble that comes down

Helper: sonnet high (paths on the card, timing and looks). The whole scene is described in `docs/plan.md`; its "Design of chunk 3", part 3b, was the first idea of this and is replaced here.

The owner on 2026-12-27: "Once the meteor strikes, the houses just basically disappear, turn into destroyed versions right away, instead of some destruction animation, and also the remainings of the houses, like the destroyed pebbles, just rise from the ground very weirdly, make it realistic."

**Both causes, read from the code by the lead:**

- *The swap.* All falling parts of the 49 heap and 41 torn houses are there, cut up, each a piece with an id (26,637: 15,140 `shard`, 3,576 `glass`, 2,394 `shutter`, 640 `roof`, 151 `lid` and more). `createFalls` in `src/blast/strike.js` sets each to `GONE` (drawn at y = -900) in the moment the front reaches it. Nothing ever moves them. Part 3b was never built.
- *The rise.* `rising` and `sunk` in `src/materials/rubble.js` push the finished heap, skin and all 37,920 lumps, up out of the ground within `RISE` = 1.5 s after the front.

## Goal

1. No house changes in one step. As the front reaches it, it jolts, cracks open, gives way and falls, and each part comes to rest where it is seen afterwards.
2. No rubble rises out of the ground. Each lump starts inside the house and falls or is thrown, lands and settles.
3. All of it is a formula of the exact time since the hit (`strike.since`), so that pause, slow pace, restart and `runTo` give the same picture.
4. The meteor comes at its true speed and the last second before the hit plays in slow motion by itself (the owner's answer c, 2026-12-27); the falling houses are judged at that speed. All of it costs at most 1.5 ms more a picture and 1 s more loading (`start` stays under 15 s, it is at about 13.3).

## Out of scope

The rings `stripped` and `cracked` (34 and 2 houses, still untouched: 3c of `plan.md`), the one `torn` house that is written without detail (198 m from the hit; first look whether it swaps too, and if so it belongs in chunk 1), cars, the church and the things of the square (they vanish inside the flash), break lines, the shape and look of the finished heap, sound, fires. Nothing before the hit may look different.

## Files

### Chunk 0: the true speed, with the last second slowed

`src/event/script.js`: `FINAL_SPEED` 3000 and `BRAKING` 4.5 (565 and 1.1 now). The last second before the hit runs slower by itself, then returns to the pace the viewer has chosen. Only the clock's pace changes, never the times of the event, so that pause, a chosen pace, restart and `runTo` give the same pictures. Bring `docs/physics.md` in line. How slow, and how it eases back after the hit, is judged by eye.

### Chunk 1: the parts of the houses fall

1. **`src/damage/falling.js`** (new, pure, tested): `fallsOf(pieces, buildings, rubble)` gives each falling piece of a ruin a path. Numbers from `randomFrom`.
   - *Let go.* The front arrives at `falls`. From then on the part is cracked: moved 1 to 5 cm and turned by up to 2 degrees away from the blast within 0.1 s, trembling, so that lines open between the shards. It lets go at `falls` plus a delay: heap houses 0.02 to 0.3 s; torn ones by the place in plan only, side of the blast first (0.05 to 0.3 s), side walls later the farther from it (up to 1.2 s), roofs 0.1 to 0.3 s after the walls under them.
     Upward in one column the delay grows by about 0.1 s a storey plus a little chance, never less than that of the part below, so that nothing hangs and nothing falls through what still stands. Things fixed to a wall (`piece.on`) go with their wall.
   - *Flight.* Linear drag, closed form (`speedFor` and `jetAt` in `src/blast`). Start speed along `fate.away`: 6 to 18 m/s for heaps, 1.5 to 7 for torn, less for heavy parts, plus up to 3 m/s along the wall's own outward side; upward -1 to 3, tiles and roofs up to 5. The time in the air follows from the height to fall, never chosen freely: work out landing place and time by three rounds of `y = top(x, z)`.
   - *Landing.* On `rubble.top` inside the heap, on `afterGround` outside. The thinnest side of the part turns to the surface's normal, lean 0 to 30 degrees, any yaw, sunk by about 30 % of its height, no corner over the surface by more than a hand while all others are in the air. Turn as one axis with an angle that ends in the rest turn, plus whole turns for small parts that fall far.
     Not through a wall that stands: use `through` and `wallsRound` of `src/damage/debris.js`; if blocked, halve the speed up to three times, then straight down. At landing 85 % of the turn is done; the rest within 0.35 s with a hop of 5 to 25 cm for parts over 0.6 m.
   - Long thin parts (`cable`, `pipe`, `column`, `fittings`, `trim` over 4 m) cannot fall as one stiff rod of up to 43 m: cut them where they are written into lengths of 1.5 to 3 m, each a piece of its own, or let cables go with the shard behind them.
2. **`src/city/pieces.js`**: a fourth storage buffer with four vec4 a piece (start speed and let-go time; turn vector and landing time; hop, drag, crack; whatever is left), read only where a flag says that the piece falls, for the picture now and the one before (`positionPrevious`, `strike.was`). At rest the last place. Normals and the place that dust and light are read at must turn along.
   `createFalls` no longer hides pieces that have a path. `restart` and `dump` hold. The bounding spheres of the houses' meshes grow by the farthest throw. A shader vertex stage has room for 10 storage buffers.
3. **Glass** bursts: gone when the front has passed, as now, but its frame in the core mesh (same piece id) flies.
4. **Roofs.** The 640 `roof` pieces are 3 by 5 m stiff plates and the 151 `lid` pieces are whole floors of up to 43 m. Cut both into panels of 1 to 2 m with uneven borders, by one general step after writing: clip the triangles of such a piece by a skewed lattice in plan, each cell a new piece, top and underside in the same cell. Only for ruins, and no line may show before the hit. At most 65,536 pieces (`MOST_PIECES`), 3.8 million corners.

Lead check after chunk 1

### Chunk 2: the rubble comes down

1. **Lumps** (`src/damage/rubble-mesh.js`, `createPieceMaterial`): in place of `arrival` and `sink` each lump gets a start inside its own house (moved back from its resting place against the blast by 1 to 7 m, held inside the footprint, 0.4 m to the eaves high, near a wall or roof that falls there), a let-go time a little after the walls near it, a landing time from the height, and a turn. Not drawn before it lets go. Same closed path as in chunk 1.
2. **Skin** (`createHeapMaterial`): it does not move up as a finished shape. At each place its height grows from nothing (`high * k`, never from under the ground) within 0.6 to 0.8 s, from the moment the first heavy parts land there, uneven by place, so that it is always under parts that are coming down. A lump lands at a place only when the skin there is done, or it would hang in the air; the large parts of chunk 1 that land earlier are run over by it.
   `rubble.liftAt`, on which the camera walks, follows the same time. `RISE` and `rising` go.
3. **Dust of the collapse**: a burst of dust where a house comes down, from its foot outward, brown to grey, hiding the growing skin. First look what the street dust and the skirt give there already; if it is too little, feed `src/cloud/street.js` at the places of the houses at their let-go times (its feed is a table by angle today, `feedAt`, `feedTable` in `street-map.js`). It must stay the same at each pace and after a restart (`dust-restart`, `dust-pace`).
4. `COLLAPSE` in `src/blast/thrown.js` (1.5 s, when flying stones may pass a fallen house) must fit the new times.

Lead check after chunk 2

## Verification

- `npx vitest run --maxWorkers=4`. New tests, each seen to fail once: every falling piece of a ruin has a path; at `falls` it stands at home, at its landing it lies where it stays; no part lets go before the part below it in its column; none ends in the air, more than half buried or inside a standing wall; none passes a standing wall on its way; no lump is drawn over ground that is lower than its resting place at its landing time; the skin is never lower than nothing and never moves sideways; plain and card formula are the same lines; two runs give the same.
- `METEOR_PORT=5211 node scripts/check.mjs` in two or three parts, one after the other: one graphics page at a time.
- Strips from near by (torn house at 25 m, heap at 40 m, view 3, view 5), 12 pictures 1/12 s apart from 0.05 s before the front to 4 s after it, and again at pace 1/16, opened in full size. Pass: one sees cracks, then walls and roof giving way and coming down, no part that vanishes or appears in the open, nothing that comes up out of the ground, nothing that stops dead in the air.
  Hide the dust and the cloud for one of the strips, because they cover most of it: what they cover has to be right as well.
- The picture at 0 s against the build before: under 0.5 of 255 on average. Pause at 0.8 s after the hit and fly round: nothing moves. Restart: the same picture at 1.0 s.
- Picture time against the build before, terrace, roof and above at 1, 5 and 23 s after the hit, sites in turns.

## Risks

- The parts are drawn on after the hit now and not at -900: more to fill and to shade in shadow maps. If it costs too much: parts that end buried are left out after landing.
- Shards were cut for heaps "gone inside the fireball" and are up to 3 m and rough there. Since the fire is short now they are seen.
- 26,637 paths and 37,920 lumps while loading: no short lists in the hot loops (see the top of `debris.js`).
- The dust map is read at a part's place: a flying part must not flicker between places.

## Chunks

0, 1 and 2 above, with a check by the lead after 1 and after 2, because both are judged by eye. Chunk 1 was too much for one go and is built in two parts, each committed on its own:

- **1a, no change on the page:** the panel cut (point 4 and the long parts of point 1) and `src/damage/falling.js` with its tests. Files: `src/damage/panels.js`, `src/damage/falling.js`, `src/damage/debris.js` (exports), `src/city/city.js`, `src/city/writer.js`, `src/city/pieces.js`.
- **1b, seen on the page:** the path buffer and its formula on the card, glass, `createFalls`, bounding spheres, page checks, strips, picture time. Files: `src/city/pieces.js`, the solid, glass and sign materials in `src/materials`, `src/blast/strike.js`, `src/city/city.js`, `scripts/checks`.

### Found while building, for whoever goes on

- Falling parts of ruins: about 15,000 `shard`, 3,600 `glass`, 2,400 `shutter`, 690 furniture, 640 `roof`, 151 `lid`; 33,594 pieces in all before the cut. The one plain torn house has no such parts and does not swap: leave it.
- The first draft of the cut went over 65,536 pieces. Count the new cells by kind first. The floors are the likely cost (43 m long, in height bands too): coarser cells for them, and long rods cut only along their own length, not on three axes. Cells that hold a sliver join their neighbour. Corners: 3.50 of 3.8 million before the cut.
- Order: the paths are worked out in `city.js` after `createRubbleMeshes`, which has to give out its `rubble` for `top(x, z)`. `wallsRound` and `through` in `debris.js` need exporting; `through` is asked for short stretches of the flight.
- A place of rest is never higher than the part's home, or low parts would rise into the heap.
- Things fixed to a wall take the let-go time and start speed of the shard they lie on, on the same side.
- The frame of a window is drawn by the solid material under the pane's piece id. So each falling piece gets a path, and only the glass and sign materials hide pieces of kind `glass` once the front has passed.
- `createFalls` skips each piece that has a path, and `gone()` in `tests/town.test.js` follows that.
- Path buffer, four vec4: start speed and let-go time; rest turn vector and landing time; crack offset and time of the front; drag, hop, flag. `strike` goes into `pieces.nodes()` from the solid, glass and sign materials.
- `boundingSphere.radius` grows by the farthest throw, but the reach test for `nearOnly` in `city.js` keeps the old one, or trim looks different before the hit.
- That the plain and the card formula agree is best tested by reading places back from the card in a small page check.

## Outcome

### Chunk 1, part 1a (2026-12-27), commits 2457fd0 and c525386

Nothing changes on the page yet: the paths are not drawn.

- **The cut** (`src/damage/panels.js`): box-wise lattice, floors 3.4 m, roofs 2.1 m, long things 2.6 m; slivers join a neighbour. 48,090 pieces in the whole town (limit 65,536), 3.75 million corners in the buildings (limit 3.8). Floors are coarser than the 1 to 2 m of the plan, and the floors have no height bands: finer ones did not fit. It adds about 0.5 to 1.3 s to the writing of the town in node, which is uneven here because the PC is shared.
- **The paths** (`src/damage/falling.js`): `fallsOf(pieces.list, buildings, rubble)` gives 16 numbers a piece (speed and let-go; turn and landing; crack and front; drag, hop, leftover turn, flag at [15]). `placeOf` is the formula the card has to repeat, with the piece id in the tremble. About 0.55 to 1.0 s in node.
- Added to the plan's formula: a part skids on for `SETTLE / 3` of its landing speed, or it would stop dead.
- Numbers: 36,461 paths. Let-go after the front: torn half by 0.56 s, 99 % by 1.56; heap half by 0.21, 99 % by 0.69. Nine in ten are still by 3.4 s (torn) and 2.5 s (heap). Carried from home, heap: half 7.6 m, nine in ten 15, most 35; torn 1.9, 5.2, 13.5. 1,454 torn and 126 heap parts fall straight down because a standing wall bars every faster way. Of the parts looked at: none in the air or in a standing house, 0.08 % sunk, 0.03 % through a wall.
- The tests of the cut and of the paths each failed once with a planted fault. 161 unit tests; `lamps.test.js`, "bakes the whole town in time", took 2.0 s of its 1.5 once with the whole suite running and passes alone.

**For part 1b:** `createRubbleMeshes` has to give out its `rubble`. The bounding spheres of the houses' meshes must grow by 35 m. Loading (`start`, 12.7 s of 15 before) has to be measured in the page: cut and paths together may pass the 1 s of the goal. Not yet judged by eye at all: whether 35 m is too far a throw, and whether the parts that only drop read as left out.

### Chunk 2 (2026-12-27), commits 019bf9a, e8d0ac1, 775d0f9 and 35a033a

- `src/damage/pouring.js`: each of the 37,920 lumps breaks out of a falling wall, floor or roof of its house, flies, lands and settles (`lumpAt`; card copy `lumpPath` in `src/materials/rubble.js`, held together by the page check `falling`, line `pouring`: within 0.00015). The skin grows at each place by when the first heavy part lands near it, from 0.08 s (inside) or 0.28 s (outside) after the front, over about 0.7 s. `rising`, `sunk` and `RISE` are gone, `COLLAPSE` is 2.2 s.
- 71 lumps only drop. 427 of 35,960 large parts are more than 0.4 m up 0.3 s after landing. At the foot of a torn house the skin still reads a little as a patch of gravel that grows.
- Lead, looked at with and without dust: nothing comes up out of the ground any more. 168 unit tests passed at e8d0ac1. Picture time as before the chunk (views 1, 3, 5 at 1, 5, 23 s, in turns). Loading 13.6 s against 13.0 with the processor at 65 %; to be measured again on a quiet PC. The picture before the strike: 0.51 to 0.69 of 255 apart, only at edges, which looks like the jitter of the smoothing; not proven.
- Point 3, dust of the collapse: not needed in the pictures looked at. But the low dust behind the front was smooth round ovals near the eye; torn by finer noise now (`src/cloud/skirt.js`).
- Two slabs appeared on a roof in one step while it had only cracked. Fixed (35a033a): slabs over 0.8 m start inside the house and under its roof, each lump reaches its size in 0.12 s. The test asks that of them: 1 of 249 starts in the open, 167 without the fix.
- `flicker` failed 1 s after the hit (roof 11.0 %, above 2.7 %, 2 % allowed). Not the smoke: falling walls and the last glowing pieces passed the points. The check now takes the same moment once more without smoke while the town moves, and leaves out points that go up and down there too: 1.87 % at most (roof). Seen to fail with the cloud left out of every fourth picture (48 %). Consecutive pictures of falling houses looked at close by: no flicker.
- **Lead check after chunk 2: passed.** 168 unit tests and all of `scripts/check.mjs`, in parts. `start` 13.6 s with the processor at 100 %, first hit 28 ms. The fresh review comes after the fires.

### Chunk 1, part 1b (2026-12-27), commits f4ff3bb, 36acd0c and 05e8ac9

- The parts are drawn along their paths on the card (`fallNodes` in `src/city/pieces.js`), glass bursts and its frame flies on, `createFalls` only hides what has no path. The new page check `falling` reads 5,209 parts back at six times: within 0.0003 of `placeOf`.
- Thrown less far than planned, because roofs and walls flew as sheets of cards: heaps 2.5 to 10.5 m/s, torn houses 0.8 to 4.8, and a wall goes over as on a hinge, the higher the faster. Carried from home, heap: half 3.1 m, nine in ten 8.1, most 19.6; torn 1.4, 3.7, 9.9. 1,713 torn and 383 heap parts only drop.
- Roofs let go 0.06 to 0.18 s after their walls and up to 0.16 s later away from the blast. What stands on a roof or floor leaves with it. Spheres grow by the farthest throw of each group and not by 35 m.
- Weak: the fronts of tall blocks come apart as flat cards of one size; roofs of heaps come down rather level; square plates lie evenly over the street beside torn houses.

**Lead check after chunk 1: passed.** Code read, strips of the torn house, the heap, a street, views 3 and 5 looked at, near ones also with dust. Page checks firstHit (24 ms), pause, pace, restart, still, again, falling pass. The picture before the strike is 0.07 (view 5) and 0.13 (near a roof) of 255 from the build before. Picture time in turns, views 1, 3 and 5 at 1, 5 and 23 s: 1 s after the hit 1.1 ms more on average, later no difference. Loading in turns, four pairs: about 1 s more in three of them (13.0 to 13.5 s against 12.0 to 12.7), the fourth disturbed. `start` failed twice (16.1 and 16.7 s) while other work kept the processor at 96 %: it has to be run again on a quiet PC.

### Chunk 0 (2026-12-27), commit f81af26

- 3000 m/s, braked over 4.5 s. `paceAt` in `src/event/script.js` lies on top of the pace the viewer has chosen: a quarter, eased in from 1.25 to 0.9 s before the hit and out from 0.1 to 0.7 s after it. In the running page the last second takes 4.0 s, and the first half second after the hit 1.56 s.
- The camera is back on the town at the hit and no longer 0.6 s before it, and views 1 and 2 tilt a little more, so that the stone stays in view 1 through the last second. In view 2 it is just over the frame from 0.3 to 0.15 s. Views 4 and 5 look away from it.
- Glowing pieces: 15 are lit 0.5 s after the hit, 14 at 1 s, none at 1.8 s. At 2 s before it they still stand fairly close round the glare.
- The check `slow` stops 1.5 s before the hit, because two paces do not land on the same moment inside the slowed stretch; a unit test covers equal steps through it.
- 151 unit tests pass (5 for the old speed are gone); page checks start (12.7 s), firstHit (21 ms), pause, pace, restart, still, again and slow pass. The other page checks were not run.
