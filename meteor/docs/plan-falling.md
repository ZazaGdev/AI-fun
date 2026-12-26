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

0, 1 and 2 above, 0 and 1 built together, with a check by the lead after 1 and after 2, because both are judged by eye.

## Outcome
