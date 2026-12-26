# The smoke: sharper, with real detail up close, and no torn edges

Helper: sonnet high (judgement in looks, and a new way to smooth over time). The whole scene is described in `docs/plan.md`.

The owner on 2026-12-26, from a camera some 30 to 60 m from the dust: "I think we can do a better job with how the smoke looks at the moment. Maybe make it more high quality and more textured, and also it's still a bit glitchy."

What the code shows. The first is a hypothesis until a run proves it; the others are read from the code.

1. **Torn edges while the camera moves** (reproduced, clean at rest). `compose` in `src/picture/air.js` joins cloud, street dust and trail into one layer before the smoothing over time, and `resolve` looks the history up with one distance per point (`told`).
   At an edge between layers that distance jumps, so neighbours read their history in different places.
2. **Soft**: the march is half size, `resolve` always gives the mean of nine half size points, the history is half size too and read bilinearly.
3. **No fine detail**: `src/cloud/march.js` steps by `max(cell * 1.05, way / 100)`, 1.5 to 5 m, while the noise has sizes down to about 1 m. The dust is opaque within 3 to 8 m, so only its skin needs short steps.
4. **Thinned near the eye on purpose**: `mix(0.1, 1, smoothstep(3, 75, t))` and `nearby = smoothstep(170, 35, t)` in `march.js`, `mix(0.06, 1, smoothstep(8, 80, t))` in `street-march.js`. That is the blur in the owner's picture.

## Goal

Flying through and round the dust, live and at rest, its edges stay whole and it shows lobes on lobes down to about 0.3 m at 25 m from the eye. In the thick of it one still sees some 25 m. At most 2.5 ms more a picture at 1920 x 1080 on the card of this PC.

## Out of scope

The fluid itself, the shape and colour of the cloud as a whole, its times, the fire inside it, the mist, the town.

## Files

1. `src/picture/layers.js` (new) and `air.js`: each layer gets its own history (cloud, street dust, trail before and behind the box) with its own distance and speed, and they are joined afterwards, at full size. The nearer dust leads in the distance (weight alpha / z^2), so that its edge moves as one.
   Two passes of two layers each, because all targets of a pass together may hold 32 bytes a point. The half size `join` pass stays, because `picture/shock.js` reads `air.dust`.
2. `src/picture/half.js` and the marches: rays moved by part of a point from picture to picture (16 places after Halton, `seen.nudge`), gathered into a full size history by how near each sample falls. History read with a bicubic lookup and clamped to mean +- 1.5 spread of nine neighbours; what the clamp
   moved far loses its memory, and only there the wide mean shows. At rest a running mean without a clamp, held after about 56 pictures as now.
3. `src/cloud/march.js`: coarse steps until dust is met, one coarse step back, then short ones, `clamp(t * 0.01, 0.3, coarse * 0.34)`, until it is opaque; at most about 160. The light is worked out anew only when some thickness has been passed.
   One finer size of lobes, about 0.15 to 0.4 m, coming in from 90 to 25 m, that erodes the edge. Erode, never shift: noise in a shift combed the cloud into hair before.
4. `march.js` and `street-march.js`: thinned near the eye only within about 3 to 25 m.

## Verification

- First the proof: step 1 alone, moving camera, against 3f64e79. If the torn edges stay, stop and say so before building the rest.
- `scripts/checks/steady.mjs`: a new check with a moving camera (moving against rest, torn edges, fine detail at rest) that fails on 3f64e79. Measured there, moving against rest and fine detail at rest: near at 12 s after the hit 1.72 and 0.533, turning at 14 s 1.86 and 0.462, low at 20 s 1.24 and 0.832,
  from the side at 34 s 1.17 and 0.485.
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

**Files.**

1. `src/blast/jets.js`, `src/cloud/source.js`: jets and hot lumps feed the fluid only on their way up (faster than about 6 m/s), thinning out toward the end instead of stopping at once. The torn curtain and the mass near the crater stay as they are.
2. `src/blast/thrown.js` (new, the flight as pure functions) and `src/city/thrown.js` (new, the picture): 400 to 700 real pieces in the air as instances with flat broken faces, 0.15 to 2 m, many small and few large, dark damp earth and rock, turning, `positionPrevious` right.
   - Drag by the square of the speed, by size: a stone of 1 m hardly slows, a clod of 0.2 m does so clearly. Start speed 30 to 95 m/s, steep, in the same bundles and gaps as the jets.
   - Each piece ends where one of the stones, slabs or blocks of `src/city/ejecta.js` lies, and that one shows only from then on. The last ones land about 10 to 14 s after the hit. A few larger ones follow the rays of `physics.md` out to about 300 m.
   - Where a large one lands: a low, flat, torn kick of dust in the street dust, gone within about 2 s. No ball.
3. Trails: one in four of the pieces, the larger ones, draws a trail from its own path: 0.3 to 1 m wide at the stone, 3 to 6 m after 4 s, torn by the noise along its length, with gaps, thickest near the crater. A point of the trail stays where the stone passed, sinks at no more than 1 m/s, drifts with `WIND` and thins out over 5 to 9 s.
   Marched with the dust or drawn as ribbons that face the eye: whichever holds at 20 m from the eye and costs less; soft where it meets houses and the ground.

**Verification.**

- Unit tests: every flight ends within 0.3 m of its stone on the ground; none goes through a wall that stands at that time; a trail's points never sink faster than 1 m/s; two runs give the same; nothing that goes down feeds the fluid. Each seen to fail once.
- In motion, as strips of six pictures 1/6 s apart from 1 to 12 s after the hit, from view 1 (the terrace on the hill), view 5 and [300, 52, 70] to [40, 0, 150]; each opened in full size. Pass: no round soft blob in any picture, every falling thing has edges, trails lag behind their stones.
- The cloud at 12, 23 and 52 s beside the old one: not thinner at its foot. If it is, give the mass back near the crater, not through falling jets.
- All checks and the picture time as above. Fast small stones may flicker with the smoothing over time: they need their motion, and under about 1.5 pixels they are left out.

## Outcome

**2026-12-26, first run (sonnet high).**

- Nothing that goes down feeds the smoke any more, and the round puffs are gone (0647389). The bright dots were the thin top of the street dust, where only the highest peaks of the noise were left; it fades out there now.
- **Cause 1 at the top of this plan is wrong.** With a history for each layer the torn edge stays: 3.6 against 2.8 to 4.1 before (blocks of 2 x 2 pixels in 10000 that are sharper moving than at rest), and it is there with the street dust off. With the history off it is 0.6, with the clamp off 0.4, and the rim is gone in both;
  without the clamp the moving picture differs more from the one at rest (2.85 against 1.75). So the rim comes from the clamp (mean +- 1.6 spread of nine) at work on the moving history of the cloud alone. Files item 2 keeps a clamp of +- 1.5: it has to be rethought before it is built.
- three 0.188: in a pass with several outputs, statements that feed only the second output are dropped without an error.
- Not done: the check with a moving camera, the page checks and the picture time after 0647389, Files items 2 to 4, all of chunk 2 but its first file.
