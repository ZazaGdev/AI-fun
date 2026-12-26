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

## Outcome
