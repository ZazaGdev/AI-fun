# The smoke: sharper, with real detail up close, and no torn edges

Helper: sonnet high (judgement in looks, and a new way to smooth over time). The whole scene is described in `docs/plan.md`.

The owner on 2026-12-26, from a camera some 30 to 60 m from the dust: "I think we can do a better job with how the smoke looks at the moment. Maybe make it more high quality and more textured, and also it's still a bit glitchy."

What the code shows. The first is a hypothesis until a run proves it; the others are read from the code.

1. **Torn edges while the smoke moves** (proven 2026-12-26, see Outcome). The camera has no part in it. The smoke changes in place (lobes give way to others, the light goes on), so a memory of ten pictures (`SHARE` 0.1 in
   `src/picture/air.js`) lags behind, and the clamp of `resolve` on nine jittered points cuts that old picture off at one point and not at the next.
2. **Soft**: the march is half size, `resolve` always gives the mean of nine half size points, the history is half size too and read bilinearly.
3. **No fine detail**: `src/cloud/march.js` steps by `max(cell * 1.05, way / 100)`, 1.5 to 5 m, while the noise has sizes down to about 1 m. The dust is opaque within 3 to 8 m, so only its skin needs short steps.
4. **Thinned near the eye on purpose**: `mix(0.1, 1, smoothstep(3, 75, t))` and `nearby = smoothstep(170, 35, t)` in `march.js`, `mix(0.06, 1, smoothstep(8, 80, t))` in `street-march.js`. That is the blur in the owner's picture.

## Goal

Flying through and round the dust, live and at rest, its edges stay whole and it shows lobes on lobes down to about 0.3 m at 25 m from the eye. In the thick of it one still sees some 25 m. At most 2.5 ms more a picture at 1920 x 1080 on the card of this PC.

## Out of scope

The fluid itself, the shape and colour of the cloud as a whole, its times, the fire inside it, the mist, the town.

## Files

1. `air.js`, `resolve`, the cure: `SHARE` 0.25 (0.3 from item 3 on, because denser dust near the eye shows more of the lag), and a soft clamp. Mean and spread come from 17 points: the nine of now and eight more in a ring 3 half size points away. How far the old picture lies from that mean, as
   `d = |old - mean| / (spread + 0.03 * |mean| + 0.002)`, the largest of the four channels, turns it over softly to the present one: `mix(old, own, smoothstep(1.5, 5, d))`. One history for all layers stays. A history for each layer was built and did not help: do not build it again.
2. After 3 and 4, `src/picture/half.js` and the marches: rays moved by part of a point from picture to picture (16 places after Halton, `seen.nudge`), gathered into a full size history by how near each sample falls, read with a bicubic lookup, with the soft clamp of 1. The full detail is for the picture at rest,
   where a running mean without a clamp is held after about 56 pictures as now; with a memory of four pictures a moving one can only get part of it. The half size `join` pass stays, because `picture/shock.js` reads `air.dust`.
3. `src/cloud/march.js`: coarse steps until dust is met, one coarse step back, then short ones, `clamp(t * 0.01, 0.3, coarse * 0.34)`, until it is opaque; at most about 160. The light is worked out anew only when some thickness has been passed.
   One finer size of lobes, about 0.15 to 0.4 m, coming in from 90 to 25 m, that erodes the edge. Erode, never shift: noise in a shift combed the cloud into hair before.
4. `march.js` and `street-march.js`: firm dust (lobes, `d.z` over 0 in `march.js`) is thinned near the eye only within about 3 to 25 m. The thin rest between the lobes keeps the old thinning (3 to 75 m, and the patches of `n.w` from 35 to 170 m), or it lies over everything as a flat grey veil.
5. `street-march.js`: the street dust in front is the softest part of the picture from the owner's place. It gets the same finest lobes and their light and shade as `march.js` (`fineOf` of `surface.js`, carried by the street dust's own two sets), from 90 to 25 m, and short steps at its skin there.

## Verification

- `scripts/checks/steady.mjs`: a new check on the torn edge, seen to fail before item 1 is built. In blocks of 2 x 2 points, the share that is sharper moving than anything within 2 blocks at rest, by over 1.5 of 255, in 10000 (`measure` in the lead's `torn2.mjs`, 1920 x 1080).
  Before and after item 1: near at 12 s after the hit 8.5 to 10.5 and 0.6, from the side at 34 s 6.5 and 1.4, turning at 14 s 3.8 and 1.1. Allowed: 3. And fine detail at rest, which was 0.533 near at 12 s, 0.462 turning, 0.832 low at 20 s, 0.485 from the side: it has to grow clearly with items 2 to 4.
- The mean distance between moving and rest does not grow over 1.25 near at 12 s (1.69 before item 1, 1.23 after it).
- `npx vitest run` and `npm run check` in full, the checks `steady` and `flicker` above all, in parts side by side with `METEOR_PORT` 5211 to 5214. Never 5210.
- Picture time old and new in turns, 1920 x 1080, views 1 to 5 at 12, 23 and 52 s after the hit and once inside the dust.
- Stills and strips of six pictures from the owner's place, at rest and moving, looked at in full size and in crops. Before and after side by side.

## Risks

- Noise of the march shows where the history is given up: the wide mean there, and a look at strips, not only stills.
- Memory: five full size targets twice. The scale of `picture/scale.js` has to go on working.
- More lit steps cost most: give up the finest lobes first, then the length of the short steps.
- A shader may hold 16 samplers.

## Chunks

Chunk 1 is everything above. Chunk 2 is the thrown earth below, with a goal, files and checks of its own.

Lead check after chunk 1

### Chunk 2: what falls has weight

The owner on 2026-12-26, on the live page, with a picture (4-round-puffs-falling.png in the folder of the brief): "This smoke particles kind of falling down is a bit unrealistic." Single round soft puffs over the houses and the bay.

**The cause, proven by the lead** in a copy of 3f64e79, 4, 7 and 11 s after the hit, from [300, 52, 70] to [40, 0, 150]. The 104 jets of `src/blast/jets.js` have no stones in them. Each is 3 to 5 soft balls (`eachHead` in `src/cloud/source.js`), never smaller than 0.9 of a cell of the fluid (1.3 to 1.6 m in the first seconds),
which put dust and speed into it along a flight path for up to 8 s, on the way down as well. So what falls is smoke, in balls of the size of a cell. With the jets off the puffs are gone. With all clumps (jets and hot lumps) feeding only while they rise faster than 6 m/s they are gone too, and the cloud keeps its size and shape.

**Still open, a second and smaller cause:** a few round bright dots of 5 to 16 pixels that stand still in the paused picture, one of them at about x 1723, y 490 of 1920 x 1080, 7 s after the hit from that place. They stay with the jets off, and with the cloud or the trail hidden. Not looked at yet: street dust, mist, the glow of the head.
Find it first, by turning one off at a time.

**Goal.** What falls is stones and clods with weight. Behind the larger ones hangs a thin torn trail of dust, which slows down, spreads and drifts with the wind while the stone falls on. No round blob anywhere, and no smoke that falls by itself.

**Files.** (Written anew by the lead on 2026-12-26: the pieces that lie round the crater do the flying themselves. So nothing is drawn twice, nothing pops in, and each lands exactly where it lies.)

1. Done in 0647389: jets and hot lumps feed the fluid only on their way up.
2. `src/blast/thrown.js` (new, pure): the flight of each piece of `ejectaGeometry` (its `userData.pieces` has kind, place, size and range of corners).
   - Linear drag as in `jetAt`, by size (a stone of 1 m hardly slows, a clod of 0.2 m clearly does), so that the flight has a closed form: from the start near the crater, the landing place and the time in the air, the start speed follows. Steep, 30 to 95 m/s, in the bundles and gaps of the jets.
   - Start 0 to 0.6 s after the hit, landings from about 2 to 14 s, the farther and higher ones later. Turning by a fixed axis and rate that ends in the turn in which the piece lies.
   - Slabs stuck in the rim do not fly: they are folded up with the rim. Loose slabs, stones and blocks do. The little skirts of earth round a piece come up only when it has landed.
   - `EJECTA` gets some 40 larger pieces more, along two or three rays out to about 300 m, fewer on the side of the sea (`physics.md`), on free ground only.
3. `src/city/ejecta.js`: per corner the attributes the flight needs, moved in the vertex stage by the exact time since the hit (`fields.strike`), so that pause, pace and restart need nothing of their own. `positionPrevious` right, shadows too. Before the hit nothing is seen.
   In the air there have to be enough small ones to read as rain of earth: if 1100 are too few, add small clods that end in the ground (instances, 0.15 to 0.4 m).
   (1 to 3 up to here are done: 0647389 and 9f10b59, step A.)
4. **Step B, more to be seen outside the cloud.** Most stones stay within 70 m of the hit, where the cloud hides them, so the rain of earth reads weak from view 1 and view 5. About 300 larger clods and stones more, 0.45 to 1.1 m, that come down 60 to 220 m from the hit in the bundles of the jets, few on the side of the sea,
   on free ground only (`dry` in `ejecta.js`), thrown by `throwPieces`, those with `blocked` left out as in `clodGeometry`. They stay where they land, sunk by 0.3 to 0.5 of their height. Coarse ones (`ICO`), in the mesh of the clods, so that `EJECTA.most` stays.
5. **Step C, trails and kicks**, `src/city/trails.js` (new) with its pure part in `src/blast/drawn-trails.js` or the like, so that tests reach it.
   - About 150 of the larger pieces (rays, blocks, the new ones of step B, the larger stones; the ones that fly farthest and highest first) draw a trail from their own closed path (`flightAt` of `thrown.js`, its copy for the card in `materials/flying.js`).
   - A trail is a ribbon of some 24 points in time behind the stone, from now back to at most 5 s ago and never before the start. A point stays where the piece passed at its time, sinks at no more than 1 m/s, drifts with `WIND` of `src/cloud/grid.js` (grown in over its first second), spreads from 0.3 to 1 m at the stone to 3 to 6 m
     after 4 s and thins out over 5 to 9 s. After the landing it goes on ageing until it is gone. All from `strike.since`, so that pause, pace and restart need nothing of their own.
   - Torn by noise along its length and across it (the 3D billows or `mx_noise`), with gaps, thickest near the crater and where the piece is young, soft at both sides. Never a line of even width and never a string of beads. The noise is fixed to the place in the air and not to the stone, or it seems to run along the trail.
   - The ribbon faces the eye. Where the path comes straight at the eye it collapses: widen it there to its own width.
   - A kick, where a piece over 0.8 m lands: 5 to 8 short ribbons of the same kind and mesh, thrown outward from the landing place low over the ground (each with a closed path of its own, up 0.4 to 1.2 m and out 1.5 to 4 m), brown, torn, gone within about 2 s. No ball and no ring.
   - Lit like the street dust (`DUST`, sun, sky and `shade` as in `street-march.js` or `skirt.js`): warm at the sun's side, dark brown before the bright sky.
   - Drawn after the dust layer, because that is laid over the whole scene: into a target of its own at half size or full, with premultiplied colour, and laid over `hazy` in `src/picture/pipeline.js` before `shock.bend`. Soft against the scene's depth (`awayAt` of `half.js`, fades over about 1 m), and hidden by dust that stands before it by
     its share and distance in `air.dust` (r distance, g share; see `clear` in `shock.js`). The camera is jittered by the smoothing for the scene's passes: these ribbons must be drawn without that jitter, or they tremble in a paused picture. Built once while loading as the other passes are (`firstHit` in `check.mjs` measures it).
   - At most 1.5 ms a picture at 1920 x 1080.

**Verification.**

- Unit tests: those of `tests/ejecta.test.js` hold for the new pieces too; a trail's points never sink faster than 1 m/s, lie on the path at age 0, drift with the wind and never lie under the ground; a kick is gone after 2.5 s; two runs give the same. Each new one seen to fail once.
- In motion, as strips of six pictures 1/6 s apart from 1 to 12 s after the hit, from view 1 (the terrace on the hill), view 5 and [300, 52, 70] to [40, 0, 150]; each opened in full size. Pass: no round soft blob in any picture, every falling thing has edges, trails lag behind their stones.
- The cloud at 12, 23 and 52 s beside the old one: not thinner at its foot. If it is, give the mass back near the crater, not through falling jets.
- All checks and the picture time as above. Fast small stones may flicker with the smoothing over time: they need their motion, and under about 1.5 pixels they are left out.

## Outcome

**2026-12-26, first run (sonnet high).**

- Nothing that goes down feeds the smoke any more, and the round puffs are gone (0647389). The bright dots were the thin top of the street dust, where only the highest peaks of the noise were left; it fades out there now.
- **Cause 1 at the top of this plan is wrong.** With a history for each layer the torn edge stays: 3.6 against 2.8 to 4.1 before (blocks of 2 x 2 pixels in 10000 that are sharper moving than at rest), and it is there with the street dust off. With the history off it is 0.6, with the clamp off 0.4, and the rim is gone in both;
  without the clamp the moving picture differs more from the one at rest (2.85 against 1.75). So the rim comes from the clamp (mean +- 1.6 spread of nine) at work on the moving history of the cloud alone. Files item 2 keeps a clamp of +- 1.5: it has to be rethought before it is built.
- three 0.188: in a pass with several outputs, statements that feed only the second output are dropped without an error.
- Not done: the check, the page checks and the picture time after 0647389, Files items 2 to 4, all of chunk 2 but its first file.

**2026-12-26, the torn edge again (lead).** Measured in one page with switches, near at 12 s after the hit, points over 1.5 in 10000 and mean distance from the picture at rest:

| | torn | distance |
|---|---|---|
| as it is | 10.5 | 1.69 |
| only the camera moves | 0.3 | 0.96 |
| only the smoke moves | 9.2 | 1.63 |
| memory of 4 pictures, old clamp | 2.3 | 1.09 |
| memory of 4 pictures, soft clamp on 17 points | 0.6 | 1.23 |
| no memory (grain everywhere) | 19 | 0.40 |

- Looking the history up at another speed does not help: seven were tried (none, the even motion, the whole flow, with the roll of the head, mixes), and the present one is the best near by, with the clamp off.
- So the first cause was wrong twice: neither the layers nor the camera. The history for each layer is dropped, and Files items 1 and 2 are written anew. Shorter steps at the skin (item 3) also leave less grain for the memory to hide, so they come before the full size history.

**2026-12-26, items 1, 3 and 4 (sonnet high, looked at by the lead).** Item 1 is in (9557b9a): torn 0.6 / 1.1 / 1.3, distance 1.23. Items 3 and 4 are built and not committed yet. Near at 12 s the great cloud has lobes on lobes now. To put right before the commit:

- A flat grey-blue veil over the middle from the side at 34 s, and a paler, flatter cloud near at 12 s: thin dust near the eye is as dense as the lobes (item 4 as written above).
- The street dust in front is as soft as before (item 5).
- Distance 1.41: `SHARE` 0.3 (1.17 near in a trial).
- Terrace at 23 s costs about 4 ms more, where 2.5 are allowed: beyond about 120 m short steps show nothing, so there the old four steps of a third are enough.

**2026-12-26, items 3 to 5 committed (d5dacf2, builder).** The list above is done, with these differences from the plan:

- The veil from the side at 34 s was not the thin rest. It was the cloud's firm dust between `d.z` 0 and 0.4, so the new thinning (3 to 25 m) comes in over `d.z` 0.4 to 1, not 0 to 0.3.
- The cloud's short steps are `t * 0.015`, at least 0.45 m (were `t * 0.01`, 0.3 m), for the terrace's time. Near at 12 s they look the same. Giving up the finest lobes instead showed no gain.
- Street dust: finest lobes, their light and shade, and short steps as item 5 says, with the light reused within a thickness of 0.25. Only short steps may go past the old 100: with 160 for all, a flat peach sheet lay over the shore and sea in the turning view.
- `SHARE` 0.3.

Checks: unit tests 121 of 121; `steady`, `flicker`, `cloud`, `strike`, `wave`, `start` pass (start 12.3 s). Torn 0.2 near, 0.3 turning, 0.9 side; distance 1.12. Fine detail at rest 0.541 near, 0.433 turning, 0.459 side, against 0.533, 0.462, 0.485 before: it has not grown by this measure.

Picture time, three rounds each with an idle card, old (after item 1) to new in ms: terrace at 23 s 26.4 to 28.9 (+2.6, the only one over 2.5; one longer round of that view alone gave 21.0 and 21.2). All other views -2.4 to +0.7.

Still wrong:

- **Low in the street at 20 s one sees less than before**: the road, rubble and far lamps are lost in an even brown within some 12 m, against the Goal's 25 m. It is the street's firm dust thinned at 3 to 25 m. With the street thinned 8 to 80 m as before and the new lobes kept, the street shows again with more texture, and near at 12 s is only a touch softer. One line: `cap` in `street-march.js`.
- The great cloud loses its fine lobes for a moment when the two noise sets change places (seen in the strip near at 12 s, pictures 4 to 6). The build before does the same; the finer lobes follow the same fade.
- Item 2, the full size history, is not built.

**2026-12-26, lead check of items 1 and 3 to 5.** Looked at near at 12 s, low at 20 s and from the side at 34 s, beside the old ones: sharper in all three, no veil.

- The street dust keeps its old thinning (8 to 80 m) for all of it, so that low in the street road, rubble and lamps show again. This beats item 4 for `street-march.js`.
- `resolve` weighs the nine points by how near they are (`exp(-d^2)`, at rest `exp(-1.5 d^2)`), where it took their plain mean before: fine detail at rest 0.581 near, 0.450 turning, 0.471 side (0.541, 0.433, 0.459 before it), torn 0.2 / 0.4 / 0.9, distance 1.14.
  Taking the middle point alone at rest gives 0.625, but the picture then jumps from soft to sharp at each pause, and `smoke-uncombed` fails for it (1.5 to 1.8, allowed 1.1).
- **Item 2, the full size history, is put off.** With a memory of three to four pictures it helps only the paused picture, and too sharp a paused picture is what fails above. Take it up again only if the owner still finds the smoke soft, or for the bright rims round leaves in front of dust (low at 20 s), which come from the half size layer.
- Terrace at 23 s: +2.6 ms where 2.5 were allowed, within what one build varies by itself. Accepted, to be measured again on a quiet PC.

Chunk 1 is done. Next: chunk 2.

**2026-12-26, chunk 2 step A (9f10b59, builder) and the rims (lead).** The stones round the crater fly and land where they lie: 42 far ones on three rays, small clods, checks start, again and strike pass.

- Before dust the stones had bright rims of 1 to 3 points and pale smears behind them, and leaves had rims as well. Three causes: the smoothed picture holds the colours of stone and sky in one point, and dust was laid over both by one distance; the history of the dust did not know for which depth it was made;
  and at rest a point on an edge is before the stone in one picture and behind it in the next. Cure: `src/picture/edge.js` tells the two colours apart, dusts each and mixes them again; `resolve` keeps the depth beside the history and refuses a past of another depth, asking its neighbours and then its own place first.
- New check `rims`: points brighter with the stones than without them, for each darker one. 1.99 moving and 1.84 paused before, 1.1 to 1.2 and 0.4 to 0.9 now, 1.4 allowed.
- `flicker` hides the flying stones now: one that passes a point is a change that is meant (5.0 % from the roof 1 s after the hit with them, before the cure already).
- Still there: single bright points between leaves before dust, low at 20 s.

**2026-12-26 to 27, chunk 2 steps B and C (two builders).** Step B (66fa95e): 307 heavier clods and stones, 0.45 to 1.1 m, come down 60 to 220 m from the hit and stay. Step C: a first draft (298cc8b), then ef48f17 after the lead's look: its falling trails read as rain.

Built (`src/blast/drawn-trails.js`, `src/city/trails.js`), 450 ribbons in all (the draft had 1866 and more):

- 100 trails of the rising stones. Each gives off dust for 4 to 7 s after its start, then what hangs goes on ageing and drifting. A fifth are broad and dense, two in five middling, two in five faint.
- 30 crumbling clods trail on the way down, in 90 stretches of 0.35 to 1.2 s with gaps of 0.7 to 2 s, 2.5 to 4 m wide.
- 260 kicks of 52 pieces (no slabs, over 0.8 m, the big ones outside the cloud first), gone within 2.5 s.
- Every ribbon swells and narrows where its dust was left and fades toward its own two borders.

This differs from Files item 5: fewer trails (100, not about 150), dust stops 4 to 7 s after the start, and the sky part of the colour is warm (the grey-blue one made falling dust look like rain).

Checks: unit tests 142 of 142 (`tests/trails.test.js` is new, each of its 8 tests seen to fail). Page checks `start` (12.4 s), `firstHit` (28 ms), `rims`, `flicker`, `steady`, `strike`, `again`, `still`, `cloud`, `wave` pass.

Picture time against the build before steps B and C, 1920 x 1080, in turns on a shared PC. One build against itself varies by up to 5 ms, so this shows no large cost and cannot prove the 1.5 ms:

- At 12 and 23 s, two runs each: between -1.1 and +1.4 ms in every view.
- At 5 s, when the trails are busiest, six runs each: above -0.4 ms (mean), terrace +0.6 ms by the median and +1.7 ms by the mean.

Still wrong or not looked at:

- The kicks are faint: a small brown smear round the stone that shows only from near by. Near the crater they are hidden in the cloud.
- A falling stretch far off is a thin torn streak some 10 points wide, and from the terrace a few of them stand upright.
- Against blue sky the thin parts of a falling stretch look grey-blue, only its dense parts brown.
- Looked at at 4, 5, 9, 10, 11 and 12 s after the hit, not in every second from 1 to 12.
- The cloud's foot at 12, 23 and 52 s was not set beside the old one here. Steps B and C do not feed or change the cloud.

**2026-12-27, white dots (lead).** Stones one point wide stood as tiny white dots before the dark cloud, and single leaves as bright specks: in the picture smoothed over time such a point is mostly sky. `edgeOf` now takes its colours from the picture before that smoothing, where each point holds one thing only.

Unit tests 142 of 142. Page checks `start` (13.3 s), `firstHit` (28 ms), `rims` (0.61 moving and 0.30 paused, from 1.1 to 1.2 and 0.4 to 0.9), `flicker` and `steady` pass. No new check for the dots: they were judged by eye in crops.
