# POV: You Are a Bear (#5484)

Helper: sonnet medium (the design is written out here; the lead judges every picture)

The owner's words: "What I want is to showcase a day in a life of bear from bear's eyes. as a fun ultra realistic game cycle". And: "must be playable
fully in browser, no need of blender. No need for phone version for start".

**Realism is what the owner judges, and the paws are in every picture.** Fur that looks like a carpet, a smooth brown glove, or a low-poly toy is a fail. After
that it has to be fun: it is allowed to be silly.

## Goal

On http://localhost:5250/ one day of a brown bear, seen through its own eyes, 60 to 90 seconds long, that starts again every morning:

1. **Morning.** Eyelids open on a mossy cave, lying on the side, one big paw on the moss right in front of the eyes, low sun in the mouth of the cave. Space or click: stretch and
   yawn. A heavy walk out of the cave through a sunlit fir clearing to the ledge of a waterfall. The mouse looks round. The body walks by itself.
2. **Afternoon.** The bear stands in shallow water on the lip of the falls and looks downstream. Salmon leap up at it in different arcs, now and then a fast golden one, and between them
   driftwood, an old rubber boot and a snapping crab. Aim with the mouse, A/D or arrows. Click or Space to chomp.
3. **Evening.** Time is up or the belly is full: sunset, stars, fireflies, waddle home, pat the moss, tilt sideways, eyes close, crickets, snoring. A card: fish caught, best combo, belly,
   "Next Morning (Day 2)". Each day is a little faster and different.

Title "POV: You Are a Bear" with the button "Wake Up", which starts the sound. Runs at 60 pictures a second on a desktop PC.

## Out of scope

- Phone and touch, WebGL fallback (without WebGPU: one clear sentence), more places, a map, scores online, a web page around it, posts, `git push`.
- Blender and any model not made here or CC0. Blood. People. Real place names or brands.
- Every other folder of this repo. `../tsunami/` and `../meteor/` may be read and files copied from them, never edited: other sessions work there right now.

## Files

Folder `bear/`, laid out like `../meteor/`: `package.json`, `vite.config.js`, `index.html`, own `.gitignore` (`node_modules`, `dist*`), port 5250 (`BEAR_PORT`), `base: './'`. Same exact versions of three (0.188.0), vite,
vitest, playwright. Plain JavaScript modules, each under 500 lines. three only from `three/webgpu`, `three/tsl`, `three/addons/...`; look names up in `node_modules/three/`, not from memory.

| Folder | Job |
|---|---|
| `src/main.js`, `src/ui/` | start, title, small HUD, card |
| `src/day/` | pure code, no three: the clock of the day, phases, salmon arcs, chomp rules, belly, combo, how days differ, seeded random |
| `src/body/` | the shape of the paw, skeleton, gait, reach, stretch, chomp, pat, head movement, eyelids |
| `src/fur/` | strands: roots, curve, light. Also used for moss and grass |
| `src/place/` | the one path, ground height, cave, clearing, trees, river, falls |
| `src/fish/` | salmon, boot, driftwood, crab, splashes |
| `src/picture/` | sky, sun, shadows, passes, grading, haze and shafts, drops on the eye |
| `src/sound/` | sound |
| `public/textures/`, `public/models/` | CC0 files only, at most 45 MB in all, listed in `docs/CREDITS.md` |
| `scripts/look.mjs`, `scripts/check.mjs` | stills and checks in headless Chrome |

Comments only say why. No long dashes. No local paths, names or addresses in any file: the repo is public.

### Space, time, body

Metres, y up. The path runs towards -z. One curve, about 27 m: bed (0, 0, 0), mouth of the cave at 7 m, clearing 7 to 19 m, bank, ledge at 27 m. The ground is one height function; upper river and ledge at y = 0
to -0.3, pool below the falls at y = -2.3.

One clock with fixed steps of 1/120 s. No `Math.random`, no wall clock in anything that moves: seeded numbers and day time, so that two runs with the same inputs match. `window.__bear` for the
scripts: `ready`, `state()`, `pause()`, `play()`, `runTo(phase, seconds)`, `input({yaw, pitch, chomp})`, `view(name | {from, to, fov})`, `stats()`.

Eye height 0.78 m while walking (bears carry the head low), 1.0 m at the falls, field of view 68 degrees upright, looking 13 degrees down on the walk. The lower edge of the picture then meets the ground 0.7 m ahead.

- **Gait.** Cycle 1.2 s at 1.45 m/s, left and right half a cycle apart. A paw lands 1.0 m ahead of the eye and **stays nailed to that point of the ground**, toes spreading under the weight, until it leaves the picture below; then it
  swings forward again in an arc 0.2 m high, wrist first, toes hanging, claws last to land. So at least one paw is in the picture for 90 % of the walk. Each landing: a dull thump, the head sinks 3 cm on a damped
  spring, leaves and moss spring aside. Sway 4 cm and roll 2 degrees at the step rate, nod at twice the rate. Heavy, never bouncy.
- **Arms.** Shoulders at (+-0.24, -0.28, +0.12) from the eye, two bones each to the wrist, elbow outwards and below the picture. The visible forearm is long enough that its upper end never shows.
- **Muzzle.** The top of the own muzzle with the wet black nose stands in the lower middle, out of focus, about 7 % of the picture's height, more when the head dips or chomps.
- **Shadow.** The bear throws a real bear's shadow: a simple smooth body with head, round ears and four legs that walk, drawn only into the shadow maps.

### The paw (`src/body/paw-shape.js`)

A solid made of distance functions, turned into a mesh once at load (surface nets, 4 mm cells, about 0.3 s, normals from the gradient). Paw space: wrist at the origin, toes to -z, up +y. Sizes of a big brown bear:

- Forearm: round cone from the elbow (0, 0.34, 0.20) radius 0.082 to the wrist (0, 0.055, 0.01) radius 0.060, a slight bulge of muscle on the upper third.
- Back of the paw: ellipsoid at (0, 0.047, -0.06), half axes (0.080, 0.040, 0.078), joined to the wrist with a smooth union of 3 cm. The wrist shows as a soft fold.
- Five toes at x = -0.064, -0.034, 0, 0.034, 0.064, the middle ones 1.2 cm further ahead, the inner one smallest. Each a chain of two round cones: knuckle (0.92 x, 0.052, -0.108) r 0.0215, middle joint (x, 0.049, -0.140) r 0.0205, tip (1.04 x, 0.028, -0.163) r 0.0185.
  Smooth union between toes only 5 mm, so that clear furrows stay between them; toes to the back of the paw 2 cm.
- Pads below: one wide pad under the ball, five round toe pads, one small pad at the wrist, 6 mm proud, black-brown cracked leather, no fur.
- Claws: one each, own mesh, 6.5 cm along the curve, oval section taller than wide (13 by 9 mm at the root), curved down on a radius of 6 cm, blunt worn tip, coming out of the top of the toe tip from under a tuft of fur. Horn: dark
  grey-brown at the root to pale yellowish at the tip, fine lengthwise grooves, scratches, some dirt, roughness 0.35 to 0.5.
- The left paw is the mirror image with other random numbers, so that no tuft is mirrored.
- Skeleton: forearm, hand, and for each toe a base and a tip bone (12). Weights by distance to the bones, smoothed. Movements: spread, curl, claws out, flat under load.

### The fur (`src/fur/`): the heart of the picture

Real strands, not shells and not a texture. Per paw 70,000 strands, each one ribbon of 5 pieces that turns to the eye, thinned at random by lowering the instance count.

- **Data.** One interleaved instanced buffer per paw: root, length, skin normal, comb direction, colour, seed, bone numbers and weights, offset to the root of its clump. Roots are spread by triangle area and a density map: none on pads and claws,
  full on forearm and back of the paw.
- **Kinds.** 45 % underfur: 50 to 60 % as long, thin, wavy, dull, darker. 55 % guard hair: straight, slightly bent, shiny, tips lighter.
- **Length.** Forearm 4 to 5.5 cm, wrist 3 cm, back of the paw 2 to 2.5 cm, toes 1.2 to 1.6 cm, tufts of 2.5 cm between the toes and over the roots of the claws. Every length times a random 0.75 to 1.2, and slow noise so that the coat is uneven.
- **Comb.** From the elbow to the wrist and on to the toes, a little outwards at the sides, laid on the skin, turned by two sizes of noise (4 cm and 1.2 cm) by up to 25 degrees. Hair leaves the skin at 25 to 35 degrees.
- **Curve** in skin space, then moved by the bones: `P(t) = root + L * (T0 * t + (comb * 0.55 - normal * 0.25 + gravity * 0.15) * t^2)`, T0 between normal and comb. Then drawn to the tip of its clump with `t^1.5` times `clump`: about 900 clumps per paw, 0.25 dry, 0.85 wet.
  Then `sway * t^2`: one spring per paw, driven by the acceleration of the paw, plus a little wind. Never through the ground: height at least that of the ground under the paw.
- **Width.** 0.30 to 0.42 mm at the root, tapering to a point, never under 0.75 of a pixel at its distance. If it is widened, its colour stays and the count may fall with distance.
- **Colour.** Root nearly black-brown, middle warm brown, tips honey to pale gold ("grizzled"), in patches of 3 to 8 cm; legs and paws darker than the upper arm. Each strand its own shade, +-15 %. In linear light about: root (0.018, 0.010, 0.006), middle (0.085, 0.045, 0.022), tips (0.30, 0.18, 0.085).
- **Light.** An own `LightingModel` (class exported by `three/webgpu`), so that sun, shadow maps and environment work as for everything else. Per light: diffuse `sin(T, L)` times a soft wrap of the skin normal; a white highlight and a second, coloured, wider one, both along the strand (Kajiya-Kay with shifts of -6 and +9 degrees, shift
  jittered per strand); light from behind that glows through the tips (`pow(dot(-L, V), 6)`, tip-coloured), which makes the golden rim against the morning sun. All times the shade of the coat: `exp(-k * (1 - t) * depth / max(dot(N, L), 0.15))`. Environment: irradiance of the sky at the normal bent
  towards the comb, times `mix(0.12, 1, t)`. Highlights stay sharp enough to show single hairs.
- **Skin below:** the mesh itself, dark brown, in the colour of the roots, so that nothing pale shines through.
- **Shadow.** The mesh, blown up by a third of the hair length, casts the shadow; the strands only receive. No shadow of the mesh on its own strands (offset along the light by the length of the hair).
- **Wet.** `wet` 0 to 1 per strand by height above the wading line and after splashes: darker (times 0.45), clumps 0.85, highlights 3 times stronger and narrower, drops that run off after a shake. Dries slowly.
- **Speed vectors.** `material.mrtNode` gives the velocity from this and the last picture's bones, sway and camera, otherwise TRAA smears.
- Moss and grass use the same strands, without bones: short, green, three sizes, bent aside by the paws.

### The places

- **Cave.** Solid of distance functions with noise at three sizes, a low vault 5 m wide and 2.4 m high that narrows to a mouth 3.2 m wide. Rock from CC0 sets, mapped from three sides, darker and damp in the low corners, moss on everything that looks up, real moss strands
  within 2.5 m of the bed, roots hanging at the mouth, drops falling. Light inside is only what comes through the mouth: a shared function `insideLight(position, normal)` gives the share of sky and the soft light from the mouth as a disc (falling with the distance, warm from the sunlit ground
  outside); it multiplies the environment light of **every** material, the fur too. Dust in the shafts.
- **Clearing.** Firs all round, sun low ahead and to the left through the trunks, shafts, haze over the ground, dew. Ground of moss, needles, earth and a trodden trail, with real height. Ferns, grass, mossy stones, stumps, fallen trunks, cones, twigs, roots: CC0 scans with fewer triangles.
  Near trees as geometry, further ones as pictures of the same trees, mountains beyond in blue haze.
- **Falls.** The lip is a horseshoe: the bear stands at its deepest point and the arms run downstream on both sides, so that the bear sees the falling water left and right, the boiling pool below ahead, then rapids, wooded banks, a valley and the sky. 2.3 m of fall over dark, stepped, mossy rock.
  - Water is one surface along the flow: upper river, lip, free fall, pool. The flow coordinate is **travel time**, so that every streak speeds up and stretches as it falls, as real water does. Clear and green-brown over the lip, tearing into white strands, holes that show wet rock.
  - Threads and drops on the card (about 40,000), stretched along their speed; soft mist where it hits, lit by the sun, with a faint rainbow in the afternoon.
  - Pool: white boiling foam that spreads, tears and drifts off in streaks; standing waves; reflections of trees and sky.
  - Round the paws the water parts, piles up in front and leaves a wake. The fur is wet up to the wrist.

### Chomping (`src/day/`)

- A fish starts in the pool and flies as a thrown body, so that near the top of its arc it passes through a window 1.0 to 1.7 m ahead of the eyes, 1.3 m to either side, -0.5 to +0.45 m high. Day 1: one every 1.5 s, gravity 7.4 (a touch slow), later days faster, up to 9.8, one every 0.75 s, sometimes two.
- A chomp looks at the thing nearest to the middle of the view, within 13 degrees (day 1: 16) and 1.9 m, 0.10 s after the press. Hit: head and paws are drawn to it. Miss: paws clap on water, 0.45 s to recover. Next chomp possible 0.55 s after a hit.
- Salmon +8 % belly, golden +20 %. Combo counts hits in a row; a miss or a hazard ends it. From 2 on the words "CHOMP x2!". Boot: 1.4 s dazed, slow head shake, the boot flies off. Driftwood: crunch, splinters, 1.0 s. Crab: pinches the nose, hangs there, shaken off, 1.6 s.
- The afternoon ends when the belly is full or after 38 s (day 1). A person who tries fills the belly in about two of three days.
- Seen: the lunge takes 0.10 s, both paws close on the fish from the sides, water bursts, everything stops for 60 ms, the fish beats in the paws, goes to the mouth at the lower edge, the head shakes, drops fly onto the eye. No blood.

### Light of the day and the picture

Three CC0 skies (morning, afternoon, sunset) and a night of code (stars, moon), each with the exact direction and colour of its sun, blended over a few seconds, also in the environment light. HDR, `RenderPipeline`, shadows in cascades (first one 2.5 m, for the paws), ambient occlusion, TRAA with
right velocities, shafts of light, depth of field that is noticed only when waking and close up, light bloom, blur on the lunge, AgX, gentle grading, grain, drops on the eye. Near plane 0.04 m. The start is `../meteor/src/picture/` (pipeline, scale, sky).

### HUD

Belly bar, fish counter, day with a sun or moon: small, thin, bone-white, lower corners. Words such as "CHOMP x5!" big for a moment. Nothing else over the picture.

## Chunks

Each leaves a page that runs, tests that pass, commits on `main` by path (`git add bear/...`, never `git add -A`), prefixes `feat:`, `fix:`, `docs:`, `test:`, no attribution lines, never a push.

1. **The paws.** Project, picture, morning light, a piece of mossy ground, both paws with fur and claws, gait, `look.mjs` with close views. Nothing else.

Lead check after chunk 1

2. **The rules.** `src/day/` with its tests and a made-up player.
3. **Cave, clearing, walk.** Waking, stretch, eyelids, the way to the ledge.

Lead check after chunk 3

4. **Falls and the first catch.** Water, salmon, chomp, wet fur, splashes. Then the first look of the owner.

Lead check after chunk 4

5. **The whole day.** Hazards, combo, evening, night, card, next day, HUD, title, sound.
6. **Speed, checks, README, credits.** Then one fresh review of everything and the last look of the owner.

## Verification

Headless only (`channel: 'chrome'`, the flags of `../meteor/scripts/chrome.mjs`, refuse if it is not the NVIDIA card), one browser at a time, runs under two minutes, everything closed after. Stills go to the session's scratch folder. Port 5250 only.

- `npm test`: path, ground, gait (a planted paw moves under 1 mm, no paw under the ground, a paw in the picture for 90 % of the walk), paw shape (closed mesh, sizes in the ranges above), roots (none on pads, none longer than planned), the rules of chomping, whole days with a made-up player over 200 seeds
  (every day ends, 60 to 90 s, belly full in 50 to 80 % of them, every window reachable), same inputs give the same day.
- `npm run check`: the page plays two whole days by itself with real key and mouse events: phases in order, a catch, a miss, each hazard, the card, day 2 faster than day 1, nothing in the console, no address outside, pause holds everything.
- `npm run check -- --speed`: 1920 x 1080, a whole day with nothing else on the card: 99 % of pictures under 16.6 ms on the RTX 5070 Ti, and the picture scale steps down by itself on a slower card.
- `npm run look -- <folder>`: stills at fixed moments.

**Realism list**, for every still at full size and in crops. Each "no" is fixed or written down:

1. Can single hairs be told apart at the edge of the paw, and do they lie in clumps, uneven, with lighter tips?
2. Does the light run along the hair and glow through the tips against the sun?
3. Does the paw have weight: toes spread, contact shadow, moss pressed aside, no sliding?
4. Are claws horn and not plastic, pads leather, nose wet?
5. Any surface over half a metre with no detail at 1 m? Any repeat one can see?
6. Do sun, shadows, reflections and sky agree? Is the cave dark where it should be?
7. Does the water stretch as it falls, tear and turn white? Does it part round the paws?
8. Would a stranger take a still at half size for a photo or a film shot? If not, what gives it away?

## Risks

- **The fur looks like straw, wire or felt.** Straw: too thick and even. Wire: highlights too white, no shade at the roots. Felt: no clumps, no length differences. Judged at 0.4 m, at 0.9 m and against the sun.
- **Strands thinner than a pixel flicker.** Least width, TRAA with right velocities, and a look at six pictures 1/60 s apart.
- **No Blender.** If the shape of the paw does not hold up close, the owner gets a still and a plain word about it.
- **Speed.** Two paws are 1.4 million triangles, the forest more. Order of giving way: trees further off as pictures, shafts, strands, picture scale.
- **Loading** over 12 s: build in parts, one line of progress.
- Other sessions work in the same repo on the same branch and use the same graphics card: commit by path, short runs.

## Round 2 (after the owner's first look; beats anything above that says otherwise)

The owner's words: "let's look up references on the bear paws because it looks pretty weird right now. And we also need to add some sounds. And also when the bear takes a bigger step, you can see that
the hands are not attached to anything. After catching, let's say, 5 fish, the bear should go back to the cave. We should have that view as well. And also the catching of the fish does not look so
natural or good. Wherever I click the mouse, it still tries to catch fish in front of him with his paws, which is not UX friendly."

Out of scope in this round: boot, driftwood, crab, title, end card. Reference photos are only looked at, never put into the repo.

### What the photos show, and ours does not

- **Leg.** A thick column, nearly as wide as the paw, with no narrow wrist; long coarse hair hangs over the wrist. Ours is a tube with a round mitten on its end.
- **Paw.** Broad and low, wider than long, a flat dome. The toes are one short row that the hair nearly hides, told apart by shallow furrows only. Ours are five separate balls.
- **Claws.** They leave the front of the toes from under the hair, lie close together and nearly parallel, first go ahead and then curve **down** until the tips touch the ground. Thick at the root,
  flattened from the sides, about as long as the toes are visible. Colour from dark at the root to pale horn, or pale all along. Ours stand up like needles and fan out (`CLAW.lift` 0.36, thin root).
- **Hair.** Longer on the paw than ours (it falls over the roots of the claws), darker on the paw than on the leg, combed from the leg to the claws, with stray hairs at the outline.
- **Catching at falls.** The bear stands still on the lip, neck stretched out, and takes the fish with its **jaws** as it comes; the paws stay on the stone, at most one lifts and comes under the fish.
  The fish hangs across the mouth, both ends to be seen beside the muzzle. Then it is held down with a paw or eaten.

### Design

- **5 (chunk A). Paws and forelegs.** `paw-shape.js`, `paw-mesh.js` (claws), `skeleton.js`, `gait.js`, `pose.js`, `fur/roots.js`. Paw and claws as above. The leg goes on past the elbow: an upper arm with its own bone up to a shoulder
  at about (+-0.2, -0.28, +0.15) from the eye, behind and below it, two bones by reach with the elbow back and out, lengths stretched by at most a quarter where a pose needs it. The far end is then behind the eye in every
  pose, which replaces the cheat of `forearm()`. Test: over the whole day, biggest step, stretch and widest lunge included, no point of the far end lies in the picture. Each new still is judged beside a photo.
- **6 (chunk B). Aim and catch.** The place clicked is the aim: a ray through the pointer, not the middle of the picture. The ring follows the pointer; A/D and arrows move the same ring, Space bites there. The head turns only a little
  with the pointer (about 22 degrees to a side), so that a fish does not run away from the pointer. The fish is chosen at the press (nearest to the ray, now or at the end of the lunge, within the cone), the lunge takes
  about 0.2 s. The head goes to that place, the muzzle opens, the fish is taken across the jaws and beats there, the head shakes, one paw (the side of the click) may come up under it, the other stays on its stone. No fish
  there: the jaws snap shut at that place, with a splash there if it is water. Tests: clicks left, right, high and low move head and jaws to within a few degrees of the click, hit and miss alike; `players.test.js` still holds.
- **7 (chunk C1). The way home.** Built first, by its own builder.
  - *Five fish.* `salmon.belly` and `golden.belly` both become 0.2 in `src/day/numbers.js`, so the belly is full at the fifth fish and the rule that is there (`bellyFull`, then `sunset`) ends the fishing.
    `CHOMP.full` 1.1, so that the fifth fish is swallowed first. Time up ends it as before, with fewer fish. The bar at the lower left then shows fifths.
  - *Light.* One number `evening` from 0 (morning, fishing) to 1 (dusk), from the pose, handed to a small module `src/picture/evening.js` that moves uniforms and light colours only: sun colour to deep orange and about half as strong,
    sky light to a dim violet-blue, haze to dusky rose, shafts and the glow round the sun redder, background darker and graded from orange at the horizon to blue above, the patch of sun on the bed and the warm light in the mouth of the
    cave fading, exposure a little up. In `asleep` it goes on to a blue near-night. **The sun stays where it is in the sky**, because shadows, shafts and the hole in the cave are made for it; no second sky picture. The muzzle's own
    lights follow. Nothing may be compiled or built while playing.
  - *Cuts by the lids.* The bear is never seen turning round: the lids shut, and it is somewhere else when they open. `sunset` (3.5 s): the bear lifts its head to the falls, the light turns gold, lids heavy, shut at the end.
    `home` (10 s): lids open at once on the way back, about 11 m from the bed and facing the cave, which stands there in the last light with its dark mouth ahead; heavy walk, head a little higher than in the morning (about -13 degrees),
    so that the cave is seen from outside for at least 4 s; through the mouth, inside, slower, lids shut at the end at about s 1.6. `asleep` (8 s): lids open on the bed as in the morning, lying on the side, dusk in the mouth of the cave;
    the near paw lifts and pats the moss twice; two long blinks, each lower; focus goes soft; lids shut for the last 1.2 s. Then the next day, whose first picture is shut lids too, so the join is not seen.
  - *Gait.* `gait.js` gets a way to walk: `OUT` as now, and `HOME`, which runs along the same path backwards (s falls, yaw turned by half a turn, left and right swapped, `eyeAt` as it is), with its own length and slowing at the end. The
    default is `OUT`, and everything it gives stays the same to the last digit. `pose.js` uses `HOME` in `home`. Look at all users of `head.s` and of a fixed looking direction: moss pieces near the way (`place.update`: ahead is now the
    other side), `headNear` (`z - 0.2`), `shadow-bear.js`, `insideShare` for the muzzle in `main.js`, `falls.update`, footprints.
  - *Clock.* `endless` goes to the next day when the phase `card` comes (no card in this round), not in `sunset`. `runTo` keeps working for every phase.
  - *Tests.* The fifth fish starts `sunset` and no sixth can be caught; order of phases to day 2; on the way home a planted paw moves less than 1 mm, no paw under the ground, the arm's far end out of the picture (as `tests/pose.test.js`
    does for the way out), the head in the way's middle and never in the rock (`rockAt` in `src/place/cave.js`); lids are shut (1) at every cut, on both sides of it; no jump of the head over 3 cm in one step of 1/120 s while the lids are
    open. `players.test.js`: a day takes 45 to 95 s, one who tries gets 5 fish in at least 95 of 100 days, the lazy one in fewer, one who only hammers the button is slower than one who aims. `npm run play` must see `sunset`, `home`,
    `asleep` and day 2. New stills in `look.mjs`: `sunset`, `home-1` (start), `home-2` (before the mouth), `home-3` (inside), `home-step` (biggest step), `asleep-1`, `asleep-pat`, `asleep-2`.
  - *Judged by.* Is it evening at first sight, warm and dim, and still readable? Does the cave look like the place one came from? Do paws and forelegs hold up on the way back as they do on the way out?
- **8 (chunk C2). Sounds.** After C1, by a fresh builder.
  - *Where from.* Only the 38 CC0 recordings that are already on this PC, with a table of names, authors, pages, licences and usable seconds beside them. **Nothing more is fetched from freesound.org by a helper or script** (the site shuts out ClaudeBot; the owner allowed what was there on 2026-12-26). Not used, as
    their origin is unclear: 675436 and 488348. What is missing (yawn, jaws snapping shut, swallowing) is made from these recordings (lowered, layered, cut) or by code. Each one used goes into `docs/CREDITS.md` with name, author, link, licence and day of reading.
    `../tsunami/` is read only: `src/sound/{sound,mixer,levels}.js`, `scripts/sound/loops.py` and `tests/sound*.test.js` there are the pattern
    (start on the first key or click, no console warning, quiet when hidden or paused, limiter, loops with spare ends). Copy what is needed, make it smaller, nothing about flood or town.
  - *Loops.* River and falls (loudness and dullness by distance to the ledge along the way: a far murmur in the cave, full at the ledge), birds of a fir wood (morning and day, gone in `sunset`), crickets (from `home`, full in `asleep`),
    air of the wood very low, the bear's own slow breath (always low, close, faster after a bite).
  - *Single sounds.* Heavy soft steps at each landing of a paw (`recentLandings` in `gait.js` gives them; on earth, on stone and in water at the ledge), at least 4 different ones and never the same twice in a row; yawn and stretch growl;
    claws through moss; a fish leaving the water and falling back (event `splash`); jaws snapping shut (hit: wet and dull; miss: teeth and splash); chewing and swallowing; water shaken off with the head; a content low grumble at the fifth
    fish; patting the moss; snoring in `asleep`, going on softly under the shut lids into the next morning. A real bear is best; a dog's or a pig's sound lowered is fine if it does not sound like that.
  - *Whole.* All from the events of `src/day/day.js` and the pose, in one module that can be tested without a browser. Sounds sit where they happen (left, right, near, far). M switches them off and on and is remembered; P holds them.
    Files mp3, together under 3 MB, loaded after the first picture.
  - *Tests.* Every phase and event gives the sound it should; the falls are louder at every metre nearer the ledge; loops as long as the mixer says; every file is in the credits and nothing is there unused; no single sound plays twice in
    one step. `npm run play` also reads the loudness of each phase through an analyser: each phase above -45 dBFS and below -12 dBFS on average, peaks below -1 dBFS, and no warning in the console. `scripts/sound/render.mjs <out.wav>`
    writes the sound of one played day to a file, so that it can be listened to and measured.

After A and B the owner looks again (the page and stills); C1 and C2 need no answer and go on meanwhile. Then one fresh review of the whole round.

## Round 3 (after the second look; beats anything above that says otherwise)

The owner's words: "The bear looks kind of all right. I think we need the sounds for that, and also 10 fish is enough to finish the game and go, like, be able to go back to house. And also one thing, initially when the bear is
sleeping and it kind of should stand up and go out, instead now it stays, the camera stays on the same level as it was laying down still."

The look of paws and catch is accepted: nothing about them changes. Ten fish end the fishing (done in C1). Sounds as in 8 (C2), last. Before them:

- **9 (chunk C1b). Standing up.** Lying, the eye is 0.31 m above the ground, and it walks at 0.58 m, which reads as still lying. A brown bear on all fours carries its eyes about 1 m high, as at the ledge.
  - *Height.* The way out and the way home are walked with the eye at about 1.0 m (0.95 to 1.05: the best picture decides), so `eyeAt` is one height all along and nothing rises at the ledge any more. The fishing picture stays as it is.
  - *Getting up.* The stretch stays as it is and is followed by a phase part of its own, about 1.6 s (`LENGTHS.stretch` grows by that much; `STRETCH` keyframes keep their times): paws drawn in under the chest one after the other, a short dip as it takes weight, then one heave up from 0.58 to
    full height in about 0.8 s, forequarters first, with a sway to one side and back, a small overshoot and a settling; the look goes from the moss up to the mouth of the cave. Then the first step. It must be felt as getting up, not as a lift going up. Head speed at most 1.2 m/s and no jump.
  - *Lying down.* `asleep` opens with the eye at about 0.8 m over the bed, already facing the mouth, and sinks in about 1.6 s with a roll to the side into the lying pose (`bedHead`), front first, a small bounce as the weight lands, paws set down first. The pats come after it; `LENGTHS.asleep` grows to about 9.5.
    `home` ends with the lids shutting at full height.
  - *Paws at the new height.* They must be in the picture as much as now (the test's 90 % of the walk stays) and planted as well: land further ahead (about 0.95 m instead of 0.73, as the ledge has 1.02), look down by a few degrees more if needed, stride a little longer rather than faster. Shoulder and upper arm as at the ledge.
    No cut end of an arm in any pose, 16:9 and 21:9: biggest step out and home, getting up, lying down. The snout stays where it is in the picture.
  - *Room.* `clear.js` and what hangs over the way (branches, ferns, the roof and the gap of the mouth) must leave 0.25 m round the eye at the new height; the roof of the cave too (`rockAt`). `shadow-bear.js` stands on the ground at any height of the eye. `insideShare` for the muzzle still holds.
  - *Light of the way home.* Too dark and too red now: path and fur are one brown-red. About one and a half times as bright on the way (`home` only; `sunset` and `asleep` stay), the red of the sun taken back towards gold, more of the violet-blue sky in the shade, so that green stays green and the dark mouth of the cave stays the darkest place.
  - *Tests.* Eye at least 0.95 m above the ground over the whole of `walk`, `fishing` and `home` (dips of the step allowed, 0.05); lying in `bed` under 0.35; it rises between them without going down more than 0.05 on the way, and comes down in `asleep`; speeds as above; the arm tests over the new parts; the lids are not shut while it gets up
    or lies down. `path.test.js` and `gait.test.js` change only where they name the height of the eye or the place of the step. New stills: `up-1` to `up-4` over the getting up, `down-1` to `down-3` over the lying down.

## Round 5, the simple catch (beats anything above that says otherwise; built, see its outcome)

The owner's words: "bear catching the fish still doesn't look so good. Maybe we can make the pointer of the mouse look a bit different, and if user clicks correctly, it just catches the fish instead of like a smoothed out scope that is currently there. Let's just make it simple." And of
the paws: "paws of bear looks better now". The paws are settled and stay as they are.

**Seen in a row of pictures of the old catch:** the whole view is thrown round and smeared, the fish is suddenly huge and lies above the nose instead of in the mouth, the snout rears up as a brown cone, a paw comes up twisted from below, glassy sheets of water hang in the air.

- **Pointer.** The ring goes (`#ring` in `index.html`, `hud.js`). In its place a real CSS cursor while fishing, a small cream paw print with a dark edge, 32 px, as an SVG in a data address with its hot spot in the pad: the system draws it, so it cannot lag. A still does not show it.
- **View.** Still while fishing: `look.js` brings the head to 0 there and in the sunset and no longer follows the pointer. `WINDOW` in `numbers.js` narrower for it (yaw to about 34 degrees, aside 0.9, height -0.4 to 0.35), so that every fish is in the picture.
- **Rule** (`chosenOf` in `day.js`). Every fish in sight can be caught: nearer than 3.6 m and not hidden by the ledge (above the line from the eye over the lip, `lipHeight / lipEdge`). On the fish means within 6 degrees plus the angle of 0.3 m at its distance, measured to where it is now and 0.08 s before
  and after. The nearest wins. Chosen is caught, always: the thing is kept, flies on without lip or pool until the bite, and is taken at the end of the lunge, 0.14 s for a near one to 0.3 s for a far one. `wait`, `waitCone`, `cone*` and `coneOf` go. `covers` in `throws.js` keeps 1.9 m as a number of its own.
- **Keyboard.** Space takes the fish in sight that is nearest to the pointer, however far off it is (`anywhere` with the press). The arrows no longer move a pointer.
- **Catch** (`catch.js`, `catch-shapes.js`). The salmon leaps into the mouth: from its own flight it is blended to the jaws, with its true length. The head turns only part of the way (about 0.6 of the yaw, 0.4 of the pitch, at most 22 and 9 degrees, 0.28 m forward) in one move and comes back in one. The
  jaws are low in the picture, about [0, -0.24, -0.5] from the eye, so that the snout covers the middle of the fish and head and tail stand out on both sides. The snout lifts less than half as far as before. One nod as the jaws shut, the tail beats for 0.3 s, the fish goes down under the snout, all over after 0.6 s.
  Both paws stay on their stones: `under`, `paw`, `between`, the shake, the rush blur, the snort and `fill` of the chomp go. One burst of fine drops (`drops: true`, no ribbons), a few drops on the eye.
- **Miss.** A click beside every fish: the same small move, the jaws snap, a splash where the click met the water, on the ledge or on the pool below. Nothing for a click into the sky but the snap.
- **Sound.** `shake` and the `wet` step after the catch go from `levels.js`; the file, its line in the credits and in `loops.py` go with `shake`, the tests hold the three together.
- **Checks.** Over many seeds: a click within 5 degrees of any fish in sight, at any moment of its flight, gives `caught` with its id within 0.35 s; a click 40 degrees off gives `missed`; the view does not move with the pointer; the drawn fish never jumps; the paws never leave their stones; Space with a fish in sight
  catches. `aim`, `catch`, `day`, `player(s)`, `throws` and `sound` tests change with the rule. In `play.mjs` the made-up player clicks any fish in sight, early ones too. `catch-strip` and `miss-left` in `look.mjs` stay as the row of pictures, judged by the lead before the owner sees it.

## Outcome

Started 2026-12-25, 19:13. Hours, tokens, cost and lines are counted from the session's own log at the end.

### Lead's notes for what comes next

Checked by the lead: chunks 1, 2, 3a and its one fix round. Paws and forest are approved, their look stays. Builders fill up after one narrow part, so each part below gets a fresh one. The owner said: CC0 photos and sounds yes,
computer first, no blood, no Blender.

- **3b, the cave and waking.** As "Cave" above, in s 0 to 5.5 of the way. Opening picture: lying on the side (view rolled about 70 degrees, eye 0.25 m up), one big paw on the moss 0.35 m before the eyes with the light of the mouth on its
  hair, the bright forest with its shafts in the mouth beyond, out of focus, then the focus moves there. Lids: two soft dark curves, two slow blinks, then open. Stretch: both paws reach far ahead, toes spread, claws drag through
  the moss, the head dips, the yawn closes the eyes for a moment, breath in the cold air. Then `walk` begins, all driven by `state` and `events` of `src/day/`. `insideLight(position, normal)` must reach fur, moss and rock alike. The sun reaches in to the bed.
  Rock sets that suit: rock_face_03, rock_face_04, dark_rock_02, mossy_rock (Poly Haven), scans rock_face_01 and 02 round the mouth, roots of root_cluster_01.
- **4a, river and falls**, without fish. Horseshoe lip and travel time as flow coordinate, as "Falls" above. Replaces the placeholder water, the pale gravel banks and the straight edge. First judged from the eye at the ledge, looking 12 degrees down.
- **4b, salmon and the first catch.** A salmon made by code (lofted body, scales, fins with rays, bends as it swims), afternoon light, lunge, both paws, splash, drops on the eye, wet fur. Then the first look of the owner: a local address and four stills.
- **5 and 6** as below in the plan. Speed is near its limit already: 8.4 to 10.5 ms at `way-2`, 25 million triangles over all passes. Save in the wood (shadow passes, distant strands) before adding more.
- Still open in the wood, for chunk 6: soft scans of the big fallen trunk and stumps, the even green coat of moss on trunk feet, pale thin trunks far off, dew.

### Outcome, the film

The owner took the catch as it is, easy too (2026-12-26), and wants the film before any page. `node scripts/film/film.mjs <folder>` plays one day with planned clicks and takes it picture by picture: 57 s, 1920 x 1080 at 60 pictures a second, sound of the same clicks from
`scripts/sound/render.mjs`. Left out by two fades: the middle of the walk and two of the ten fish. `--every=60` keeps one picture a second to look at first. The long run took 18 minutes, 10 of them on the graphics card. While the page is served on 5250, set `BEAR_PORT` to another port.

### Outcome, round 5: the simple catch

Built by one builder (sonnet) from the design above, one fresh review, its two findings mended by the lead. Where it differs from the design:

- The jaws are at [0, -0.22, -0.5]: at -0.24 the lower edge of the picture cut the fish off.
- A miss splashes on the ground that is drawn (`strikeOf` follows the ray), as the lip is a horseshoe and the straight edge of the rules put splashes of the side rocks far below.
- The head goes to the chosen fish and not to the click, or Space would turn it to the pointer. A click up to 0.2 s before the bear is free keeps its fish too.
- From the review, older than this round: a fish on the ledge jumped up to half a metre in one step, when it slid across a paw or off the lip. Now it stays on the side it landed on. Test: "the flight as it is drawn", days 1, 4 and 8.
- The sheets of water of a bite are gone from `ribbons.js`, only a fish that lands on the ledge has them.

**Numbers.** 207 tests. `npm run play`, no FAIL: 10 fish with 10 bites, usual 13.8 ms, 99 of 100 under 21.0 ms, longest 34.8 ms, no shader built while playing.

**Known.** Fishing is easy now: one who only clicks at the middle fills the belly on 93 of 100 days. A miss far down in the pool hardly shows in the foam. When boot, driftwood and crab are switched on, `catch.js` has to answer `hazard` first, or the head stays in the lunge.

### Outcome, round 4: the paws on the way home

The owner, dictating: "I feel like the pause when the bear comes back to the cave looks much worse than when it gets out of the cave at the start." Read as **paws**: side by side, the way home showed dark boots with a hard cuff and a thin arm on top.

- **Cause.** `armMatrices` aimed the forearm by the shortest turn from the way it was built. For a bear that faces the other way that turn rolls the arm on its back, while the hand stays upright, so the skin was wrung at the wrist. The arm is now
  faced the bear's way first (`turn` in the states of `pawAt`). The morning is as it was, to the last digit. Test: the way home has the arms of the morning, turned round.
- The print in the moss, the shade under a paw and the ground its hair rests on lay behind the paw on the way home, now under it.
- The fur gets a little warm light on the way home (`fill` in `homePose`), or it is lost on the dark ground. The moss, of the same strands, gets it too.
- `?from=sunset` in the address starts the page there (any phase but `card`).
- The halt, the cut behind the shut lids and the camera were compared too and left as they are.

### Outcome, the review of rounds 2 and 3

One fresh review of the whole range, no critical finding, all six findings mended by the lead:

- The three workers are inside the script, so the page also starts in a sandboxed frame. `npm run play` ends with a run in such a frame: it loads, a click gets the bear up, the sound begins. The server of the game has to send
  `Access-Control-Allow-Origin: *`; the preview here does.
- The afternoon waits for a bite that has begun and for the fish in the jaws. Before, the fish could jump back out of the mouth.
- In the sunset the head follows the mouse as softly as while fishing. A click or Space in the pause is dropped, a held P counts once. The drops on the eye fade out in the first second of the sunset.
- The picture scale is told the whole time of a picture and so helps the slowest cards too.
- The licence of three.js is in the built page. The thump of lying down and the pats are half and two thirds as loud as before.

**Numbers.** 193 tests. `npm run play` three times on 2026-12-26, no FAIL: usual 7.1 to 13.9 ms, 99 of 100 under 20.9 to 27.8 ms. Two of the three runs had a cluster of long pictures (404 ms in `walk`, 223 ms in `home`), each at another place, the third had
none: taken for other work on the shared PC, not proven. In the last run the picture scale went down to 0.72 for it.

**Still open, for chunk 6.** All three runs have 40 to 85 ms within the first moments of `fishing`, at 25.4 s of the day, with no shader built then: that one is the game's own.

### Outcome, Round 3 chunk C2

**Built.** The bear is heard (`src/sound/`): six loops (falls, river, fir wood birds, wind, crickets, slow breath) set by the place along the way and the time of day, and 38 single sounds from the events of the day and the times of the pose.
In the cave the outside is duller and lower and the bear's own sounds have a short made room. It begins with the first key or click, M switches it (remembered), P, a hidden tab and a stopped picture silence it. The files are cut by
`scripts/sound/loops.py`, the recordings are named in `docs/CREDITS.md`; `scripts/sound/render.mjs <out.wav>` writes a made-up day without the graphics card.

**Numbers.** 185 tests. 44 mp3 files, 1.16 MB, fetched after the first picture. `npm run play`, loudness by phase in dBFS (peak): waking -33 (-10.7), bed -40.6 (-28.4), stretch -20.7 (-5.4), walk -24.4 (-5.5), fishing -21.1 (-3.3),
sunset -19.2 (-6.2), home -25.1 (-6.1), asleep -24.4 (-5.3). 10 fish, all phases to day 2, clean console, no shader built while playing. Frame times with the card shared, not final: usual 13.9 ms, 99 of 100 under 27.8 ms.

**Differs from the design.** The breath is the sleeping pig's, lowered, and so are part of the yawn and the huff: no bear recording of either. The jaws are made of celery, a horror-film bite and a wet slap, the swallow of a wet mouth sound and a falling tone.
The pines of the bird recording are very quiet and sparse, so a wood thrush from broadleaf woods is laid under them. `render.mjs` plays a day without the hit stop.

**To be listened to** (nothing was, only measured): the yawn (does it read as one), growl and grumble, the snore (a man, lowered), the bite and the snap, chewing and the gulp, the claws through moss, the steps in the water, the birds (noise left
by the cleaning) and every loop for a join or a part that comes round too plainly.

### Outcome, Round 3 chunk C1b

**Built.** The eyes are 1 m up on the way out, at the ledge and on the way home (`EYE` in `src/place/path.js`). The stretch is followed by 1.6 s of getting up (`riseHead`, `risePaws` in `src/play/pose.js`): paws drawn in, a dip, one heave
with a sway and a small overshoot. `asleep` (9.5 s) opens standing at 0.8 m and lets itself down (`downHead`). The way home has a gold and violet light of its own (`HOMEWARD` in `src/picture/evening.js`). The shadow bear stands on the ground.

**Differs from the design.** Paws land 0.92 m ahead (not 0.95) and turn in a little as they walk: straight ahead, the planted paw was narrower than the test's 250 px. The arm's shoulder moved from 0.34 below and 0.22 behind the eyes to 0.44 and 0.62, or
its cut end showed on a look down at 21:9. The eyes look 28 degrees down on the way out (24) and 22 on the way home (13). The stride is 1.22 s (1.11). Things are kept clear of the chest's old height too (`CHEST` in `src/place/clear.js`), or flat
root mats came up on the trail. Over the cave floor the eye dips to 0.94 m above the ground. The snout's nod per angle is smaller (0.0375), so that it sits where it did at the ledge and on the way out; on the way home it is a little lower.

**Numbers.** 168 tests. `npm run play`: 10 fish, all phases to day 2, clean console, no shader built while playing, usual 7.1 ms, 99 of 100 under 21.0 ms (27.7 with the card shared). 12.7 ms a picture at `way-2` (12.1 before), 11.9 on the
way home (11.5), 11.9 at the ledge.

**Still gives the picture away.** Walking, a paw shows smaller than before and often only one at a time. Through much of the heave no paw is in the picture.


**Checked by the lead: sunset, cave and sleep are approved; the way home itself is too dark and too red (goes into 9).**

**Built.** The tenth fish (the owner's number, instead of five) or the end of the time brings the sunset; the light is moved by `src/picture/evening.js`; the bear walks home (`HOME` in `src/body/gait.js`), the lids hide the two cuts, it pats the moss twice and sleeps
into day 2. Colours only: the sun stays in its place in the sky.

**Numbers.** `npm run play`, a whole day: 10 fish with 10 bites, all phases to day 2, clean console, no shader built while playing, 99 of 100 pictures under 20.9 ms with the card shared (usual 7.0). 11.5 ms a picture on the way home, 12.1 at `way-2`. Made-up players: one who tries has
10 fish in every one of 600 days (days of 59 to 76 s), one who only hammers the button in 6 to 36 of 100. 164 tests.

**Differs from the design.** `HOME` starts at s 11.2, slows from 1.2 to 0.72 m/s, ends near 1.7. The next day starts one step after `card`, so that `runTo('card')` still arrives. A bite still going as time runs out ends as a miss. Fish and splash keep their morning colours.

**Still gives the picture away.** The back of the cave is very dim.

### Outcome, Round 2 chunk B

**Checked by the lead beside the photos of bears at falls: ready for the owner's next look.**

**Built.** The aim is the ray through the pointer (`rayOf` in `src/play/view.js`), the ring sits at the pointer, A/D and all four arrows move the same ring, Space bites there. The head follows the pointer by 22 degrees at most
while fishing (`src/ui/look.js`). The fish is chosen at the press (`chosenOf` in `src/day/day.js`), and the bear waits up to 0.25 s for a fish clicked on within 7 degrees that is still coming into reach. The head goes to the click, the
salmon is taken across the jaws, the head shakes, one paw (the side of the click) comes up under it, the other stays on its stone. A miss snaps shut at the clicked place, with a splash there if it is water.

**Numbers.** Made-up clicks straight on a visible fish within 2.6 m, days 1 to 3, 4,107 clicks: 2.5 % miss (35.5 % without the wait). `npm run play -- --from=fishing --short`: 5 fish with 5 bites by mouse and Space, clean console,
99 of 100 pictures under 20.9 ms (before the last change of the snout and the splash). Head and jaws within 6 degrees of the click. 154 tests.

**Differs from the design.** `CHOMP.lunge` is 0.17 s and not 0.2: at 0.2 the made-up player fills the belly too seldom. No lower jaw is drawn: the bear cannot see it, and its teeth beside the snout read as a boar's tusks. The snout's hair is
finer and denser than before (64,000 strands of half the width).

**Still gives the picture away.** The water that flies off at a bite has long glassy strips. The claws of the raised paw show beside the snout as single horns.

### Outcome, Round 2 chunk A

**Checked by the lead against the photos: paws, claws and forelegs are approved for the owner's next look.**

**Built.** A broad low paw with a short toe row told apart by furrows, claws 12 cm long in the shape's own units that go ahead and turn down late, dark at the root; paw hair darker than the leg's; a thick leg with a second bone up to a
shoulder (`src/body/arm.js`, `armed(paw, view, state)`), which replaces the hidden point of `forearm()`. New stills: `biggest-step`, `biggest-step-out` (the wrist furthest from its shoulder, looking down to either side), `paw-side`.

**Tests.** The ring of the arm's far end is outside the picture over morning, walk and catches, at 16:9 and 21:9, with the mouse at its limits; no bone stretched by more than a quarter; planted claw tips within 1.5 cm of the sole's
plane; paw wider than long; wrist at least 0.72 of the paw's width. 87 tests.

**Differs from the design.** Shoulder at (+-0.2, -0.34, +0.22): nearer to the eye its end showed at 21:9. It turns with the view and slides when a wrist is out of reach. Bones 0.49 and 0.45 m, elbow out and well down. The last step to the
ledge is rounded up, so the paws come to rest about 1.5 s into the fishing. Leg hair is warm brown with no grey: grey patches read as a husky.

**Numbers.** 10.9 ms a picture at `way-2`, 11.3 at the ledge, 11.0 in a catch, 13.1 at the bed, with the card free.

**Good to know.** The paw's mesh is closed only at some cell sizes (now 0.0046): after a change of the shape try others near it. Paws nearer than 1.02 m at the ledge drop off the lower edge.

**Still gives the picture away.** From behind, the claws stand like short posts, because their tips point away from the eyes. In shade the leg's hair looks brushed. In a close-up a line is left at the outer side of the wrist.

### Chunk 1 (built)

**Built.** The page on port 5250 (`npm run dev` in `bear/`): two paws from a distance-function solid, each on one drawn forearm (`src/body/`), 150,000 strands a paw with their own lighting model, clumps, sway
and speed vectors (`src/fur/`), claws, pads, gait, head movement, a furry muzzle with a leather nose, shadow-only bear body, periodic ground of 6.96 m with moss and needle strands pressed by the paws, two
scans, morning sky, one sun with three shadow cascades, TRAA, bloom, AgX. `npm run look -- <folder outside the project> [--only=name] [--speed]` writes the views and the six-picture strip. `npm test`
covers the gait (planted paw, ground, a paw in the picture, the arm's end never shown, size of a planted paw), the shape (closed mesh, sizes) and the roots (pads bare, lengths, clumps, same seed).

**The arm is a cheat.** No upper arm. The forearm (0.55 m, stretched up to 0.85 m while the paw reaches forward) aims at a hidden point beside and under the eye, so its end stays out of the picture.
The shadow of the body comes from the shadow bear.

**Numbers.** Eye 0.58 m, looking 24 degrees down, field of view 66, speed 1.25 m/s, cycle 1.11 s (five strides to the ground's period), stance 0.62 s, paws land 0.73 m ahead at x = +-0.205, paw size
1.55 times the plan's, swing arc 0.13 m, toes up to 0.48 rad late in the swing. A planted paw is about 290 to 440 pixels wide at 1920x1080 while whole in the picture, a swinging one up to about 550.
Loading: paws made in two workers in about 2.4 s beside the rest; page ready after 7 to 8 s (was 15 to 18 s). Frame time was not measured again (another session was measuring on the card); the
last figure, 3.3 ms, is from before this change.

**Differs from the plan and from the lead's start values, because the picture asked for it.** Looking 24 degrees down (20), or the planted paws sat at the lower edge. Swing arc 0.13 m (0.26) and the
hidden point lower in the swing (higher): otherwise the forearm hid the hand. The toes come up before landing instead of only hanging, which is what shows the back of the paw, the toes and the claws.
No ambient-occlusion pass. The moss scan only gives colour grain. The fern was left out.

**Still gives the picture away.** The far ground is a bare smooth plain under an empty sky (chunk 3 replaces it). In the middle of a step the forearm is the bigger shape, its long hair reads as
brushed and smooth at the outline, and the hand beyond it is small with claws as grey dots. In shade the paws are dim. The muzzle stands in front of a paw for a moment as that paw leaves the
picture at the lower middle.

### Outcome, Chunk 2

**Built.** `src/day/`: `createDay({ seed, day })`, `step(input)`, `state`, `events`, with all numbers in `numbers.js`; the whole day's throws are planned at the start from their own random stream. Tests:
`throws.test.js`, `day.test.js`, `players.test.js`, the made-up player in `tests/player.js`. Nothing on the page uses it yet.

**Events** (the head of `day.js` has their fields): daybreak, phase, throw, splash, slide, press, caught, swallow, missed, hazard, struggle, recovered, combo, bellyFull, timeUp, card, next. `input.next` on the card asks
for the next day.

**Numbers changed, because they contradicted each other.**

- Salmon +4 % and golden +10 % (8 and 20). With 8 % the made-up player filled the belly every day: about 21 fish can be caught and 12 were enough.
- The window's far corners are pulled in: at most 49 degrees to the side (1.3 m at 1.0 m ahead is 52) and at most 1.8 m from the eye (the box's corner is 2.2 m, past the reach).
- 6 % a day gives only 1.5 times the pace by day 8, not one thing every 0.75 s. The gap shrinks by 6 % a day and two at once make up the rest (a third of the throws by day 8). Gravity rises 6 % a day and stops at 9.8.

**Choices the plan left open.** Cone 16, 15, 14, 13 degrees on days 1 to 4. One of each hazard is thrown in the first 24 s. A press in `waking` is ignored. The player takes its reaction time again after each time it was
busy; without that, 0.6 s hardly differed from 0.25 s.

**Made-up players, 200 seeds, days 1, 2, 3.** Full belly: the one who tries 60, 61, 71 % (64 % in all, 21.4 fish a day); the lazy one 14, 3, 0 % (6 %, 17.3 fish); one who only hammers the button 0 % (5.1 fish).
A day with the one who tries lasts 72 to 82 s.

### Outcome, Chunk 4b-2

**Checked by the lead, the catch and its splash are approved for the owner's first look.**

**Built.** `src/play/catch.js` (the chomp as a function of the day's time: lunge, hold, mouth, swallow, miss, wet, effects), `catch-shapes.js` (paw and camera poses), `view.js` (the camera with the
mouse, and `aimOf`), `src/picture/drops.js` (water on the eye, in a third pipeline with the lunge's blur and the snort), `src/ui/hud.js` (ring, combo words, belly bar), A/D and arrows, hit stop in `clock.pass`,
wet fur with hanging drops, a fill light on the fur while a fish is held, the burst from `splash.js` (drops) and `ribbons.js` (sheets and ropes that bend the picture behind them, `water-look.js`).
Stills in `look.mjs`: `catch-1` to `catch-4`, `catch-drops`, `miss`, `slide`, `catch-strip`, `silver-front`, `silver-side`.

**`npm run play`** plays the page in its own time with real mouse and key events: Space gets up, P holds, at least 5 fish, day 2, a clean console, nothing asked for outside, no shader built while playing, and the longest
pictures with the moment they came. `-- --from=fishing` leaves out the way, `-- --short` stops at the fifth fish. `npm run look -- <folder> --speed` measures a catch too.

**Found on the way.** The page passed the mouse's angles straight to the rules, so aiming was mirrored and 12 degrees off. The first lunge stood still for about 80 ms: the pipeline with the drops drew the scene one level deeper
than the one for the walk, and three set up every object anew (1,032 bind groups, now 10). The shadow of the fish and the drops on the fur built their shaders in the middle of the game; they are drawn once while loading.
Beads cut from a strip with few corners came out as diamonds, so their outline is made per pixel. Noise with fine octaves as the edge of a sheet sparkled like broken glass, so it is read from a coarse level.

**Differs.** The paws stand upright with the claws over the flank at the hit stop, and hold the fish from below after it.

**Numbers.** With the card free, 1920x1080: 10.2 ms a picture during a catch, 11.2 at the ledge, 11.9 at `way-2`, 12.4 at the bed. A whole played day: 99 of 100 pictures under 23.4 ms, 18 of 5,748 over 25 ms,
the longest 68 ms as the fishing begins and 48 ms at the first catch. 84 tests.

**Left for chunk 6.** Loading takes 14 to 16 s (goal 12), 9 s of it shaders. The 68 ms as the fishing begins. "99 of 100 under 16.6 ms" is not reached yet.

**Still gives the picture away.** The claws and the upright paws at the hit stop are nearly mirror images. The held fish has a hard line between head and body. Ropes that lie over the fur read as strings of glass beads.

### Outcome, Chunk 4b-1

**Built** (`src/fish/`): `shape.js` and `fins.js` (the salmon as arrays, two levels of detail, 11,400 triangles near), `motion.js` (pose of a thing from the day's time and its id, the spine with its wave, C and arch),
`skin.js` (scales, three coats: red spawning, silver, golden; fins with rays), `fish.js` (up to 8 fish, two draws of body and fins, spine in uniforms, speed vectors), `splash.js` (crown, rope, film, trail, slap,
ring; one pool of 14 slots), `school.js` (fed by the clock with every step's events), `space.js`. Three new materials. The page throws salmon where the hazards were (`createDay({ hazards: false })`) and, when
fishing ends, shuts the lids over 2 s and starts the next day.

**Numbers.** 10.6 ms a picture at the ledge with one fish (card idle, 10.3 before). Ready after 14.6 to 19 s over the runs (14.8 before, 7 to 9 s of it shaders): the three materials' share was not measured apart,
and the cost with four fish in the air was not measured. `PLACE.lipHeight` -1.0 to -0.89, `lipEdge` -0.55 to -1.38; no other number changed, and no arc touches lip or falling water (test).

**Differs.** With the true lip every fish that is not caught comes down on the ledge and slides off, up to 2.5 s among the paws. The pool within about 5 m is hidden under the ledge from the standing eye, so a
leap shows only the rope of water and the top of the crown, and no fish is seen going back into the pool. The fish is turned 30 to 55 degrees out of its line of flight, so that the player sees its flank.

**Still gives the picture away.** The fish sliding on the lip is the weak one: pale, smooth, like a plastic toy laid on the paw, with no wet stone under it. The head is smoother than a real one and the mouth's
opening reads as a white line. Fins seen edge-on show as pale strokes. Splash drops close by are flat oval flecks, the crown's middle a soft column. Scales merge into a fine checker on the golden one.

**For the next builder.**

- Transform: `dayToWorld`, `worldToDay`, `turnToWorld` in `src/fish/space.js`. Day yaw is positive to the right, the camera's to the left.
- A held fish: take it out of the thing's way (the day already removes it on `caught`) and give `school.hold([pose])` each picture, an empty list to let go. A pose: `{ id, position, quaternion, length, curl,
  wave, phase, gape, arch, kind, male, seed }` in the world; `facing(forward, up, roll)` in `motion.js` makes the quaternion, head along `forward`. The body's middle is at `position`, the fish `length` long.
  Between the paws: `forward` across the view, `curl` and `phase` swung for the beating. At the mouth: the same, lower and nearer. `looksOf(thing)` keeps its colour.
- A splash: `school.splash({ type: SPLASH.land or SPLASH.slap, at, velocity, time: state.time, length, seed })`, in the world. For water on the eye take `at` from the same place.

### Outcome, Chunk 4a

**Checked by the lead, the view from the ledge is approved.** Horseshoe lip with two wide falls that face the bear, the middle open for the fish, both paws on flat stones with toes and claws to be seen.

**Built** (`src/place/`): `river-shape.js` (lip, flow lines with travel time, speeds, `WATER`, `POOL`, `APEX_U`, `NOTCHES`), `water-sheet.js`, `water-pool.js` (foam carried by eddies), `rock-face.js`, `spray.js` (drops, threads, mist, all
from the day's time), `river-stones.js` (`PAW_STONES`, `footing`), `river-dressing.js` (`settled` lays a stone into its slope), `wet.js`. The moss grows in a worker.

**For the fish.** Seen from the standing eye (y about 0.55): water at the lip 0.89 m below, lip edge 1.38 m ahead, pool 3.3 m below. `PLACE.lipEdge` in `src/day/numbers.js` still says 0.55 m. Height of the water: `waterAbove()` in `falls.js`.
Splashes at the paws: uniforms `wading[i]` in `water-kit.js`. Wet fur: `wetLine`, `wetAt` in `wet.js`.

**Numbers.** 10.3 ms a picture at the ledge with the card free, before the last round; later runs of 13 to 18 ms, at `way-2` too, were taken while other work ran and have to be repeated. Ready after 14.8 s.

**Still gives the picture away.** The near lip is a smooth teal band over flat gravel, bank rocks have the soft surface of the scans, the foam at the foot of the falls is a rather solid shelf from the side, paws in the shallow water on the last steps are dark stumps.

### Outcome, Chunk 3b

**Checked by the lead, the look of the cave, the waking and the stretch is approved.** The day now runs from `src/day/`: `src/play/clock.js` steps it and has `runTo(phase, seconds)`, `src/play/pose.js` turns its state into the picture
(`poseAt(state)`: head, two paws with the fields of `pawAt` plus elbow and roll, lids, focus, exposure, breath, look limits, furrows), `main.js` only applies it. New phases go into `poseAt`. Space or click is the press (`ui/keys.js`), P pauses.

**Built.** The cave as one solid of distance functions made in a worker (`cave.js`, `cave-rock.js`), two scans at its mouth, roots, drops, stones, a cushion of moss. `insideLight` (`inside-light.js`) reaches every material through the scene's
environment and `InsideHemisphere`, which also holds the soft lamp of the mouth; `insideShare` is the same in plain code for the muzzle. `focus.js` mixes two gaussian blurs by distance in a second pipeline that runs only while `picture.rest(true)`.

**Differs from the plan.** The bear lies with its cheek on its arm, rolled 32 degrees and not 70: at 70 nobody could read the paw. No lashes, they read as scratches. The patch of sun on the bed is painted (`BED_SUN`), because two trunks stand in the way of the real one.
The addon's depth of field was dropped, it broke moss and rock into a mosaic.

**Numbers.** 11.8 ms a picture at the bed, 9.1 ms at `way-2` with the card free. Ready after 13 to 14 s, over the limit of 12: about 7 s of it is building the shaders, for chunk 6. 58 tests.

**Still gives the picture away.** The rock inside is a little smeared, like clay, where the strike of the light is flat; moss right before the eye is an even felt; the claw furrows are thin even lines; forearms are straight in the stretch.

### Outcome, Chunk 3a

**Finished by one fix round on the lead's nine points.** Needle cards: mip bias -1.25, a cut that changes each picture (TRAA averages it), three smaller sprays for one within 11 m of the way, deeper green, about half the light through and less yellow
(`cards.js`). Trunks further back 0.3 to 0.6 m with a foot, a lean, dead twigs and the file's tiling bark, plus bare poles; the near trunks' lower part uses that bark from three sides, and the scan's disc of forest floor is drawn in: it lay as a slab up to
2.6 m wide on the trail and was the "dish" (`bark.js`, `trees.js`). Moss strands to 4 m, on the flare and round stones, a broken-up moss ground (`moss.js`, `ground.js`); pebbles, cone scales, twigs and leaves (`litter.js`); stones deeper; a cool
hemisphere light; ridges of pointed firs and a river that bends; nothing of the scans or cards within 0.6 m of the eyes (`clear.js`, with a test).

**Numbers after the round.** 8.4 to 10.5 ms a picture at `way-2` with the card otherwise nearly idle (13 to 17 ms while something else used it), ready after 8.8 to 10.3 s, `public/` 32.5 MB, 48 tests. Both the frame time and the loading are at their limits.

**Built.** The way (`src/place/path.js`, 18.75 m, one soft S) with the gait, head, arms and shadow bear following it and coming to a stand on the ledge; ground (`ground-height.js`, `ground.js`) with trail, banks, ledge and a winding river bed;
firs (`trees.js`: full trunks near, plain trunks and needle cards further off and as young firs), scans strewn by `layout.js` and `scatter.js`, moss and needle strands (`moss.js`), far ridges and dark water (`far.js`), leaf light and bending
(`foliage.js`), three shadow cascades (2.5, 12, 60 m, the last renewed every 4th picture), shafts (`picture/shafts.js`), mouse look (`ui/look.js`), the new stills in `look.mjs`. `npm test` covers the path, curves and the layout.

**Numbers.** 7.07 ms a picture at `way-2` (1920x1080, RTX 5070 Ti), 25 million triangles counted over all passes, ready after about 8.3 s, `public/` 31 MB. Sun 25 degrees left of the way at the mouth, exposure 2.7 (was 2.1), ambient 1.7 (was 1.25).

**Differs from the plan.** Ambient occlusion is baked into the ground's vertices, no screen pass. The shafts have their own 2048 map over 44 m, drawn once from stand-in materials. Needle cards are drawn smaller into the shadow maps so that sun gets through.
Far trunks use a made-up bark, because the scan's picture showed bands on a plain trunk. Cones are made by code.

**For 3b and 4.** `pointAt(s)`, `placeBeside(s, side, ahead)`, `uAt`, `offWay`, `eyeAt` in `path.js`; `groundHeight`, `riverMiddle(u)`, `riverHalf(u)`, `POOL` (-2.3), `LIP_U` in `ground-height.js`. New things on the ground go into `KINDS` and `scatter()`;
new meshes into `createPlace`, before the shafts' map is drawn, with `castShadow` if they are to shade the haze, and `material.mrtNode = ownSpeed(...)`. The cave has its space at s 0 to 5.5 (no tall things there, `inCave`); the sun stands still, so
`shafts.draw` must run again if the cave is added later than loading. `far.js` water is a placeholder for chunk 4: a ledge plane at y -0.42 and a pool plane.

**Checked.** With a still camera, pictures in a row differ in 0.04 % of pixels (no flicker to speak of; measured before the last moss and bark edits). The mouse look turns left and right with real pointer events and drifts back. Not done: dew on the ground.

**Still gives the picture away.** Scanned rocks, logs and root plates have soft, blurred surfaces and hard polygon outlines; the moss on the feet of the near trunks and the ground moss further off read as an even green coat; the gravel banks, the flat pool
and the straight edge of the ledge water at the end of the way are placeholders until chunk 4.
