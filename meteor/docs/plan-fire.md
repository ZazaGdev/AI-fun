# The fire: glowing pieces, a short fire in the cracks, burning houses

Helper: sonnet high (judgement in looks). The whole scene is described in `docs/plan.md`, the sources are in `docs/physics.md`.

The owner on 2026-12-26: "would there not be any fire around And also when the meteor is coming, would it not shatter a bit and maybe throw particles of the meteor around in the air?" And on the fire at the hit: "flash, 3 seconds of fire in the cracks, then town fires".

## Goal

1. The meteor sheds glowing pieces from its flare on: streaks that fall back behind it, spread, and go out from white over orange to red. Some still glow in the sky a second after the hit.
2. At the hit: white flash, dark earth, fire only deep in the cracks of the cloud, gone about 3 s after the hit. The crater's floor does not glow.
3. Then the town burns: about 9 houses in the ruined middle, 2 further out, 4 cars. Small at first, large after a minute or two, each with flames that have depth, light on what stands round it, a leaning column of dark smoke, and embers.

At most 2.5 ms more a picture at 1920 x 1080 in any of the views 1 to 5.

## Out of scope

- The meteor's speed (`FINAL_SPEED`, `BRAKING` in `src/event/script.js`): the owner is being asked. Everything here is worked out from `distanceLeft`, so that it holds for either answer.
- Late pieces that splash into the sea. The shape and motion of the cloud. Sound. The "90 minutes later" button. `../tsunami/`, `../media/`, any push.

## Files

### Chunk 1: the pieces, and the fire at the hit

1. `src/fall/sparks.js` (new, pure): a fixed list of about 180 pieces from `randomFrom` in `src/ground/noise.js`, never `Math.random`.
   - Let go: a third within 3.15 to 2.8 s to go (the flare), the rest from 2.8 to 0.25 s to go, denser toward the end.
   - Flight, closed form, `t` seconds after letting go: `v0` is the head's speed at that moment, the piece's own direction is the head's way turned aside by 1 to 6 %. Way along it `ln(1 + v0 k t) / k`, plus gravity. `k = drag / (BRAKING * v0)` with `drag` 2.5 for the largest to 14 for the smallest, so that a piece is always slower than the head and never passes it.
   - Glow: 0.3 s for the smallest to 1.6 s for the largest, white, then orange, then dark red, with a little flicker by time. Nothing under the ground is seen.
2. `src/fall/shards.js` (new): draws them as thin ribbons that face the eye, from the place now back to the place 0.06 to 0.15 s earlier, never thinner than about 1.5 points, bright at the front end. Light is added, so the bloom takes it. Pattern to follow: `src/city/trails.js` (own target after the dust, no jitter, hidden by scene depth and by `air.dust`, built once while loading).
   The embers of chunk 3 use the same ribbons, so keep path and look apart.
   The 8 `PIECES` in `src/fall/head.js` stay as the few big ones, but must fall back as the new ones do and not hang beside the head.
3. `src/event/script.js`: `fireAt` keeps its first 0.3 s, is down to about 12 at 0.8 s and 0 at 3.5 s. `FIRE_FOR` 3.5.
4. `src/cloud/march.js`: the fire that is seen lies in the cracks from about 0.5 s on (now 1.5 to 5.5 s) and is gone at 3.3 s. Dark earth covers the rest. Only what is seen changes: the heat of the fluid drives the cloud's rise and stays. The glow in `src/cloud/light-volume.js` follows the same fading.
5. `src/materials/earth.js`: the glow in the cracks of the crater's floor goes, `bounce` stays.

Lead check after chunk 1

### Chunk 2: the burning places, their light, their flames

1. `src/fires/places.js` (new, pure): picks the fires from the damage (`fateOf` in `src/damage/fate.js`, cars from `src/cars/ends.js`): 9 houses of ring heap or torn between 50 and 160 m from the hit, spread round it and not in one row, 2 stripped ones further out (in the roof), 4 cars that stand on free ground.
   Each has a place, the height it burns on (rubble or floor, never in the air), a size, a moment it starts (4 to 40 s after the hit) and `burnAt(fire, since)`, 0 to 1: a small flame first, full after 60 to 120 s, then steady with slow swells.
2. Light: `bakeLamps` in `src/city/lamps.js` for the fires (reach about 24 m, no hood) into a second array. The lamps within 330 m are out once the front has passed, so the one map in `src/materials/lamplight.js` changes its content to the fires' at about 2 s after the hit and back on restart. No new texture in the materials: a shader may hold 16.
   Strength follows `burnAt` and flickers, by place and time. Colour deeper orange than the lamps.
3. `src/fires/flames.js` (new): a box for each fire, marched in 12 to 20 steps at half size, noise that rises and tears into tongues, black body colours from the base up, dark gaps. No flat pictures and no even cone. Seen through torn windows and from above. Drawn after the dust as in chunk 1, with a soft wide glow that still shows when dust lies before it.

### Chunk 3: smoke and embers

1. A column of dark smoke for each fire in the same march: 30 to 70 m high, leaning with `WIND` of `src/cloud/grid.js`, wider and thinner with height, lobed by the billows, lit by the sun and from below by its fire.
2. Embers: about 25 for each large fire, ribbons of chunk 1, rising 3 to 8 m/s with swirls and wind, gone after 2 to 5 s.

Lead check after chunk 3

## Verification

- `npx vitest run --maxWorkers=4`. New tests, each seen to fail once: no piece passes the head or glows before it is let go; all are dark 1.8 s after the hit; `fireAt` is 0 from 3.5 s on; every fire has its foot on rubble, floor or car, none within 46 m of the hit, `burnAt` is 0 before its start and never jumps by over 0.02 in one step; two runs give the same.
- `METEOR_PORT=5211 node scripts/check.mjs`, one run at a time. Never port 5210: that is the owner's page.
- Strips of six pictures 1/6 s apart, opened in full size: views 1, 2 and 5 from 3 s before to 4 s after the hit; views 1 to 5 at 30, 60, 120 and 200 s. Pass: no orange ball at the hit, no two pieces alike side by side, flames that read as fire at 15 m and at 250 m, nothing that hangs in the air.
- Picture time against the build before, views in turns.

## Risks

- Pieces far away are a few points wide and can blink: hold their width and dim them instead.
- The first drawing of new passes must happen while loading (`firstHit` in `scripts/check.mjs`), and `start` has only about 1.5 s left.
- `steady` and `flicker` may count flames as flicker: leave them out there as the flying stones are, and say so.
- The map of the lamps changes under a shader that reads it: write it while no lamp near it is lit.

## Chunks

1 to 3 above. Stage 1 is chunk 1, stage 2 is chunks 2 and 3.

## Outcome

### Chunk 1 (2026-12-27)

Built: `src/fall/sparks.js` (180 pieces) with `tests/sparks.test.js`, `src/fall/shards.js` (ribbons, on from 3.2 s before to 2 s after the hit), the 8 big pieces of `head.js` on the same flight, `fireAt` 120 to 12 at 0.8 s and 0 at 3.5 s, the fire in the cracks, no glow on the crater's floor.

Numbers on the last build: 154 tests pass; all the checks named for this chunk pass; ready after 13.3 s, longest first picture at the hit 28 ms. Picture time against the build before, views 1, 2 and 5 at -2, -0.2, 0.5 and 1.5 s: from 1.0 ms less to 1.8 ms more, on a card that others used too (measured before the last change to the fire's fading).

Differences from the plan:

- Pieces are turned aside by 1.5 to 14.5 %, those let go in the last 1.2 s by up to 25 %, not 1 to 6 %. The stone comes almost straight at view 1, and at 6 % the pieces stayed inside its glare.
- 15 of the 180 are flat bits (drag 10 to 14, glow 1.75 to 2 s): with 1.6 s at most nothing was left in the sky after the hit. Streaks reach back 0.06 to 0.12 s.
- The dome of the flash tears into dark earth and cracks between 0.27 and 0.5 s, and its glare is gone at 0.55 s. Without this a pale orange ball stood at 0.5 s.
- The orange glow of the street dust round the crater (`cloud/street-march.js`) also goes by 3.3 s (it went on to 6.5 s).
- The heat in the cracks is raised up to 2 times from 1.2 to 2.3 s, or the fire was all but gone at 2 s.
- The glow of the light volume is faded where the march reads it, so `light-volume.js` is unchanged.

Still wrong or weak:

- Before the hit the pieces are small and few to see: view 1 shows them well at 2.5 and 2 s, faintly at 1.5 s, not at 3 s (inside the glare) and not at 1 and 0.5 s (the head is over the frame). Views 2 and 5 show none before 0.2 s.
- At 2.5 s in view 1 they stand in a rough ring round the head, near to a small firework.
- Seen from view 5 just after the hit they are straight streaks, nearly parallel.
- 1 s after the hit only a few small red points are left.
- At 0.5 s the fire is still a wide bright orange mass, broken by dark earth.
- The cracks have only a few spots at 2.5 s and nothing at 3 s.
- Lead check, 2026-12-27: passed. Whole diff read, 154 tests pass three times in a row (the one failure during the build did not come back, its cause is not known), 27 pictures of views 1, 2 and 5 from 2 s before to 3.3 s after the hit looked at. The page checks were not run again by the lead. The pieces are tuned again with the true speed, in chunk 0 of `plan-falling.md`.
- At 3000 m/s braked over 4.5 s only about 6 pieces glow 0.5 s after the hit and none to speak of at 1 s: the rest are in the ground by then.

### Chunk 2 (stopped part way, 2026-12-27)

- Committed: `fires/places.js`, the fires' light and `fires/flames.js` (380c947, 67b3a45, d13d255). Stopped for other work, no code changed since.
- Open, in order: woven grain on all flames (try a depth-aware 3 x 3 average of the half size layer), loose speckle round the tops, more dark gaps between the seats, spots and a look at house b, car and roof fires, motion strips.
- Then: the pale disc and dark spot in view 3's cloud against 8df5036, picture and load times, page checks, all unit tests, the full Outcome of this chunk.
