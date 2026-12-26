# Meteor: a live three.js scene

Helper: sonnet high (a big build with judgement in light and dust; every chunk has a check by the lead)

The owner's words: "Let's start working on the meteor strike, and let's make it ultra realistic and mesmerizing to
watch". Then: "we don't need to make 3 different types. We can have one setup. That we can explore."

**One strike, one size, one place, staged as well as it can be.** The viewer explores it: free camera from the first
second, pause, slow motion, restart, a few ready views. Realism and beauty up close are what the owner judges, before,
during and long after the strike. **A round orange ball and a grey ring is a fail.**

## Goal

On http://localhost:5210/ a clear evening over a small invented coastal town. The sun is low over the sea, the streets lie in
shade, lamps and some windows are lit. A second light appears in the sky, grows, throws shadows that turn through every street, and
strikes the main square. Flash, thrown earth, a shock wave that runs through town and breaks what it meets, a cloud that rolls and
rises with fire inside, dust that runs down the streets. Then stones and embers fall, fires burn, dust drifts, and the evening
light comes back over a ruined middle and a damaged edge.

## Out of scope

- A choice of place or size, a menu, a strike in the sea, a wave. A trailer, the web page, posts, any `git push`.
- People or bodies, not even far away or on signs. No real place, no joke about victims.
- Blender, downloaded or generated 3D models. **All geometry and animation is three.js code.**
- Any change outside `meteor/`. `../tsunami/` is read only and another session works in it: copy files, never edit them.
- A WebGL fallback: without WebGPU show one clear sentence at once.

## The numbers of the strike

All of it follows from these, in `src/event/script.js` and `src/blast/blast.js` (pure code, tested).

- A stone 10 m across, 1.6 million kg, braked by the air to 565 m/s: 2.5e11 J, 60 t of TNT. A quarter goes into the air: **15 t**.
- Crater: rim to rim 56 m, 11 m deep, rim 3 m high, uneven, grown in 1.6 s. The main square and all around it is gone.
- Overpressure after Kinney and Graham, with Z = r / (1.8 W)^(1/3) (r in m, W in kg) and p0 = 101.3 kPa:
  `p/p0 = 808 (1 + (Z/4.5)^2) / sqrt((1 + (Z/0.048)^2) (1 + (Z/0.32)^2) (1 + (Z/1.35)^2))`.
  Known values to test against, within 25 %: 83 kPa at 88 m, 24 kPa at 176 m, 16 kPa at 235 m, 8.3 kPa at 392 m.
- Speed of the front `340 sqrt(1 + 6p / (7 p0))`, arrival by integration into a table, wind behind the front from
  `q = 2.5 p^2 / (7 p0 + p)`, pressure over time after Friedlander with a longer, weaker negative phase that sucks back.
- What it does, before shelter and chance:

  | Distance | kPa | What happens |
  |---|---|---|
  | to 30 m | | gone, thrown out with the earth |
  | 30 to 90 m | over 80 | houses are heaps, concrete blocks a torn frame or a slope of slabs, cars thrown and burnt |
  | 90 to 150 m | 80 to 32 | timber houses flat, brick houses half down, blocks without the walls that faced the blast: floors and rooms open |
  | 150 to 230 m | 32 to 16 | roofs stripped or lifted off, gables and doors in, every window, cars pushed and dented, trees broken |
  | over 230 m | under 16 | standing: windows out, loose tiles, hanging shutters, signs down, dust on everything |

- Time, in seconds of the event: 0.3 the star lights up; **8.0 the hit** (`HIT_AT`; 21.0 until 2026-12-26, so Outcomes up to chunk 3a-1 count 13 s more); until 247 the after, and then it goes on
  burning and drifting quietly until restart. Distance left before the hit, with s seconds to go:
  `3000 * 4.5 * (exp(s / 4.5) - 1)` (565 and 1.1 until 2026-12-27), its speed never over 14 km/s. The last second plays at a quarter of the pace by itself (`paceAt`). No sound of it before the hit: it is faster than sound.

## What it must look like

Read this before writing any shader, and compare every still with it.

- **Fall (Chelyabinsk 2013).** Seconds of silence. A star that does not move but grows, then flares brighter than the sun. The sky turns
  pale around it, the whole town is lit hard and white, and every shadow turns and shortens, fast at the end. Cameras darken the rest
  of the picture. The trail is not a line of light: a thin glowing core that cools from white to red within a second, and
  behind it a thick rolling band of smoke, white and gold where the low sun meets it, twisting slowly with the wind for minutes.
- **First tenth of a second.** The picture goes nearly white, then the eye adapts and there is structure: a low, wide, torn dome of
  glowing gas, white to yellow, already broken by dark earth. It is never a smooth ball.
- **First three seconds (cratering shots, Sailor Hat 1965).** A cone of earth stands up like a crown: hundreds of dark
  jets of different length, each with a head of clods and a tail of dust, curving outward and falling. Fire shows only in the gaps between.
- **Shock wave (Beirut 2020, Sailor Hat).** A thin shimmering line that bends what is behind it, racing outward faster than all
  dust. The air is moist here by the sea: behind the front a white dome of mist forms for about a second and is gone. On the ground
  a skirt of dust jumps up where the front passes, trees whip, tiles lift in rows, windows go house by house, away from the strike.
  On the sea a dark ring runs outward.
- **Cloud.** Brown, grey and dark, dense like cauliflower, each lobe rolling up and inward, lobes on lobes, hard edges on the sunny
  side and deep shadow in the folds, golden rim where the low sun shines through. Red and orange glow from deep inside, seen through
  cracks, dying within 10 to 15 s. The head becomes a ring that rolls, on a stem that draws in dust from all sides. Then it leans with the wind and thins into veils.
- **Streets.** A wall of dust 5 to 15 m high rolls out between the houses at 25 m/s, slows down, squeezes through gaps, and
  stays as a slowly drifting haze with shafts of light. It thins over two minutes.
- **After.** Stones hit for 10 s, small ones patter longer. Embers rise and drift. Papers and leaves come down for a minute.
  Fires with black smoke that leans with the wind. Lamps and windows are dark where the front passed.

## Files

Plain JavaScript modules, each under 800 lines, comments only for a reason the code cannot show. Exact version `three@0.188.0`; dev:
`vite`, `vitest`, `playwright` as in `../tsunami/package.json`. **No Rapier**: bodies move on the graphics card (below), which also makes the page
smaller. Look up three.js in `node_modules/three/examples/jsm` and in Context7 (`/mrdoob/three.js`), not from memory.

Copy from `../tsunami/` and then change: `src/city`, `src/cars`, `src/materials`, `src/ground`, `src/picture`, `src/camera`,
`src/ui`, `src/event/clock.js`, `scripts/chrome.mjs`, `scripts/look.mjs`, `scripts/checks/report.mjs`, `scripts/checks/pace.mjs`, `scripts/checks/speed.mjs`, and
the calm sea waves (`createSeaTiles` in `src/water/bake.js`, the look of the clear sea in `src/water/bay.js`). Leave everything of the flood behind: solver,
dressing fields, rubbish, Rapier, `weather.js`. Its `docs/plan.md` tells what each part does and every fault that was found; read the chapters on
flicker, trees and nothing hanging in the air.

| Folder | Job |
|---|---|
| `src/main.js`, `src/ui/`, `src/camera/` | start, slim bar, free flight, ready views |
| `src/event/` | the clock with slow motion, the script of the event |
| `src/blast/` | pressure, arrival, crater shape, jets: pure functions, each also as a shader function |
| `src/fall/` | the meteor, its trail, its light |
| `src/cloud/` | the simulated cloud, street dust, mist dome, their light, the ray march |
| `src/damage/` | the plan of what breaks when, the bodies on the card, small pieces, trees |
| `src/ground/`, `src/city/`, `src/cars/`, `src/materials/`, `src/picture/` | as in the tsunami, changed as named here |
| `src/sound/` | chunk 4 |
| `public/textures/` | the CC0 surfaces as AVIF, the sky, listed in `docs/CREDITS.md` |

All addresses in the code are relative (`base: './'`, `./textures/...`), so that the build runs from any subfolder in a sandboxed frame, with no
request to the outside. `window.__meteor` for scripts: `ready`, `time`, `pause()`, `play()`, `pace(x)`, `restart()`, `runTo(s)`, `byHand(steps)`,
`view(name | {from, to, fov})`, `buffers()`, `stats()`.

### Time, pause and slow motion

One clock in fixed steps of 1/60 s, as in the tsunami: two runs do exactly the same. New: paces 1, 1/4 and 1/16 (button and key T), and at
1/16 there is one step in 16 pictures. So the clock also gives `part`, how far the picture stands between the last two steps, and **everything
is drawn at the time between**: what is a formula takes the exact time; bodies mix their last two states (and hand TRAA the place that was
really drawn in the picture before); the cloud is moved along its own speed to the time shown. Movement must be as smooth at 1/16 as
at 1. No `Math.random` and no wall clock in anything that moves. Pause stops all of it, the camera flies on, and the picture gets
calmer while it stands: noise of the ray march averages out.

### The town

Metres, y up, +x inland, z along the shore, sea at x < 0, as in the tsunami. Its own plan, not the tsunami's grid:

- Sea wall and promenade at x = 60, shore road 72 to 81, a small harbour with a stone pier and moored fishing boats at z = 90 to 150.
- Main square x 124 to 178, z -26 to 34, paved, with trees, benches, a fountain, parked cars, cafe tables, and a church with a 27 m
  bell tower on its inland side. **The stone hits at (150, 4)**, in the middle of it.
- Streets across at x = 118, 182, 240 and 296, streets inland at z = -168, -112, -58, 62, 118 and 172, and a wider main street with trees at z = 4 from the
  sea to the square and on uphill. Uneven gaps, blocks of 40 to 60 m. Ground from 2.5 m at the sea wall to 14 m at x = 300, then a hill to about 70 m with
  scattered houses, walls, trees and a road with a parapet. Headlands and far houses as in the tsunami.
- About 110 buildings. Those within 190 m of the strike fully detailed, those beyond simpler but still with own windows, roofs and gables that can break.
- **Every detailed building comes apart**: wall panels per bay and floor with a back and an edge, floor slabs, a few inner
  walls, roof parts, gables, frame. In the tsunami only timber houses did. A torn wall shows floors and rooms, never an empty shell.
- Lit: about a third of the windows warm from inside, street lamps with warm pools of light on ground and walls. Many small lights are too dear:
  bake one map of lamp light over the town, faded by height, added in the materials, and switched off by the arrival of the front.
- Sky: `qwantani_sunset_puresky` 2k from Poly Haven (CC0), turned so that the sun stands low over the sea, a little to the left as seen from
  the hill, direct sun matched to it as in `picture/sky.js`. If its sun is too veiled for clear long shadows, try `syferfontein_6d_clear_puresky` and
  keep the better one. Calm sea with a road of glitter.
- The surfaces are the 42 AVIF files that the lead puts into `public/textures/`, so nothing is downloaded but the sky.

### The fall

- Way: straight, from over the sea, 28 degrees steep, ending at (150, 4): head = hit + distance * (0.883 h, 0.469), h = (-0.86, -0.51) in x and z. Seen
  from the hill and from the main street it comes from the right of the sun and stays in the picture. Shadows are long and turn far.
- An untouched ready view follows it: it tilts up softly by up to about 9 degrees while the light grows and is back on the square 0.5 s before
  the hit. A viewer who has taken the camera is never moved.
- Head, core and smoke band as described above. The band is a **tube around the way with a short ray march** (12 to 20 steps through it): a lumpy body
  from noise in world space that travels with the wind, wider and softer with its age, lit by the sun, by the head and by its own heat. It has to hold
  when the camera looks along it, when it passes 100 m away, and for minutes after.
- Light by seconds to go, with the low sun as 11: 9 s: 0.01, 7: 0.15, 5: 1.2, 3.6: 6, 3: 60 (flare), 2.6: 22, 1.5: 24, 0.7: 40, 0.2: 70, 0: 90.
- Light: one directional light from the head with one 4096 shadow map over the town, alive from the first second with intensity 0 (a
  light that is added later rebuilds every shader and stops the picture). Strength by distance and burning, with a flare at 3 s before the hit that is brighter
  than the sun by far. The haze around the head glows too, and lights the clouds of the sky picture.
- The eye: exposure follows the light that reaches the camera, as a formula of time and place, not by reading the card back: fast to darken
  (0.1 s), slow to open (2 s).

### The strike

1. **Crater.** One function `craterAt(r, angle, time)` for height, used by a round patch of fine ground (rings close at the rim), by
   the bodies and by the camera. The flat ground is cut out under the patch. Fresh, dark, damp earth with stones, layers in the
   wall, torn asphalt and slabs standing up at the rim, rays of thrown earth over streets out to 120 m, thinner further out.
2. **The cloud is a fluid simulation on the card.** `Storage3DTexture`, rgba16float, 128 x 160 x 128 cells, step 1/60 s for the first 3 s and
   then 1/30 s: move (semi-Lagrangian, MacCormack for the densities), lift by heat, weight by dust, swirl kept alive (vorticity confinement), pressure solve of
   about 16 rounds, ground as a floor, cells inside standing houses closed.
   - **The box grows with the cloud**: cells of 1.4 m at the hit, 5 m after 25 s, and it drifts with the wind. Each step looks up the old state at the old
     cell size. So the first second is as sharp as the last minute, and the cloud never touches a side.
   - Kept per cell: light dust, dark earth and soot, heat. Started by the hit (a flat, uneven dome of heat, outward speed), fed for 3 s by
     the jets and for 30 s by the hot crater, later by the fires.
   - **Jets**: 72 heads on ballistic paths with air drag, 30 to 95 m/s, 35 to 75 degrees steep, uneven in size and angle. Each puts dark earth and its own speed
     into the cells it passes, so its tail is real. The same heads carry clods and stones (small pieces, below).
   - **Fine detail travels with the cloud.** The tsunami's worst fault was a pattern through which the wave slid: it flickered. So move texture
     coordinates with the fluid (two sets, renewed in turn every 3 s, faded over), and carve the densities with a tiling 3D noise (rounded
     billows and fine wisps, 128 cells, made once on the card) at those coordinates: strong at the edges, weak inside, finer near the camera.
3. **Its light.** A coarse volume, renewed with each step: how much sun reaches each cell, how much sky, and the glow of hot cells spread
   through the dust by a few rounds of blur. In the march: two-lobed scattering (bright rim against the sun), several orders of
   scattering approximated so that thick dust is not black, heat as black body colour. **The cloud shades the town**: a map of the sun behind
   it multiplies the sun light, a map of the sky above it dims the ambient light.
4. **Ray march** at half resolution: through the box, the street dust and the mist dome in one go, stopped by the depth of the scene, about 70 steps
   that skip empty space, start moved by a blue-noise pattern, smoothed over pictures with its own reprojection by the
   depth of the dust and a clamp to the neighbours, then enlarged with regard to depth edges. Laid over the picture after TRAA, as the spray in the
   tsunami. The camera can fly through it: no cut at the near side, dust close to the eye is soft.
5. **Street dust.** A second, flat simulation over the whole town, cells of 2 m: height, speed and load of a heavy cloud that runs outward, is held by houses,
   takes in air, slows, settles. Fed by the hit, by the front (dust jumps up everywhere it passes) and by each house that falls. What settles is kept:
   it greys roofs, cars, leaves and ground (the `dusted` function that replaces `weathered` in all materials).
6. **The front in the air.** In the last pass, bend the picture where the eye grazes the sphere of the front, with a fine bright and dark
   edge. Mist dome: thin, uneven, inside the negative phase between 60 and 260 m, about a second. Ring on the sea.
7. **Light of the fire**: a point light with cube shadows over the crater, alive with intensity 0 from the first second, shadows renewed every picture for 1.5 s and then
   every fourth. Colour and strength from the heat, fading within 15 s, flickering softly.

### Damage

The strike is always the same, so **what breaks when is a plan made once at the start, in plain code that can be tested**
(`src/damage/plan.js`): for every piece the pressure at its place and side (walls that face the strike get it doubled by reflection, sides once, backs 0.6, less in
the shelter of bigger houses), its strength with chance, and from that the time it lets go, its push and its spin.

- **Nothing hangs in the air**: a support graph per building (panels on slabs, slabs on walls and frame, roof on walls, signs and shutters
  on panels). Whatever loses its support lets go a moment later. `npm test` proves it for the whole town.
- Falling houses go from the side of the blast and from below, over 1 to 4 s, not all at once and not straight into the ground.
- **Bodies on the card** (`src/damage/bodies.js`): place, turn, speed and spin of up to 65,536 pieces in storage buffers, a box with 8 corners
  against a height map: ground with crater, standing houses, heaps. Gravity, wind of the blast from the formula, air drag by area, bounce, friction, sleep when at rest. No contact
  between pieces, so a fallen house gets a heap: a height map that rises while it falls, and each piece comes to rest at its own share of that
  height, tilted as it lies. A real pile of slabs, beams and bricks, with dust and small rubble that fills the gaps.
- Cars: near ones roll and land on roof or side, burnt, further ones are shoved, dented, without glass. Boats rock and sink at their ropes.
- Glass bursts inward on the near side in shards that catch the light. Tiles leave roofs in rows, as single tiles.
- Small pieces, about 100,000 on the card: shards, tiles, bricks, splinters, clods, stones with thin tails of dust, leaves,
  papers. With weight: stones fly and drop, papers flutter.
- Trees with the slow bend of the tsunami (`bend.js`): whipped by the front, swinging back, leaves torn off, near ones broken or burnt.

### After (chunk 4)

- Fires at about 25 places that follow from the damage (cars, roofs, broken shops), with flames that have depth, smoke that enters the cloud or
  leans off as its own column, light on walls nearby, embers. A few start late.
- Lamps and windows go dark as the front passes, a few flicker first, one far row of lamps stays on. Dust in shafts of the low sun. Water from the broken fountain. Hanging wires and
  signs that still swing.
- From 90 s on the air clears, and at 200 s the evening sun lies on the ruins and on the leaning cloud. It is quiet and detailed enough to walk through for minutes.
- Sound (`src/sound/`), CC0 recordings only, each in the credits: evening by the sea, no sound of the fall, then the bang after distance over 340 m/s,
  long rumble with echo from the hill, glass and falling houses near the camera, patter of stones, fires. All follow the camera and the pace, pause stops them, sound button and key M.

### Camera and bar

As in the tsunami: drag, W A S D, E and Q, Shift, wheel, Space pause, R restart, H bar, 1 to 5 views; new T slow motion, later M sound. **The camera is never
inside things**: it slides along standing houses and heaps, stays over ground and crater. Views: 1 hill terrace towards town, sea and sun (start), 2 street at eye height with the
square at its end, about 170 m away, 3 rooftop near the strike, 4 promenade, 5 high above. They have to be beautiful before, during and after. A viewer who touches nothing
sees the whole event from view 1.

## Chunks

Each leaves a page that runs, tests that pass, and commits on `main` that hold only files in `meteor/` (`feat:`, `fix:`, `docs:`, `test:`, no attribution lines,
never push). State and lessons go under `## Outcome`, short.

1. **The evening and the fall**, in three parts, each by a fresh builder. At the hit the light fades to calm again for now.
   - 1a **The town runs.** The copied parts fitted to the new plan of the town, ground, street things, cars, plants, sky, sun, evening exposure, simple
     sea, clock with paces, camera with views and walls, bar, `main.js`, `look.mjs`, first tests.
   - 1b **The town is worth looking at.** Houses that come apart (whole here), church, square, harbour, lamp light, lit windows, the sea with its
     glitter, stills up close.
   - 1c **The fall.** Way, head, trail, light, turning shadows, the eye, the tilt of the views, `check.mjs` with pause, restart, pace, camera and start.
2. **The strike.** Blast formulas, crater, simulated cloud, jets, their light and shadow on the town, ray march, fire light, street dust, front in the air, mist dome, ring on the sea.
   Built in parts: 2a simulation, 2b look, 2c motion, shadow and camera, 2d the late cloud (all built), 2e crater, street dust, front, mist,
   sea ring.
   **Then the owner's first look** (the brief wants it early: one strike from light to dust cloud), while chunk 3 goes on.
3. **The damage.** First the houses that come apart (moved here from 1b, all other houses are whole boxes of panels without backs and insides), then
   plan, support graph, bodies on the card, heaps, cars, glass, tiles, small pieces, trees, settled dust.
4. **The after and the sound.** Fires, embers, lamps, clearing air, sound.
5. **Up close and ready for the web.** Rounds of stills against the realism list at every distance and time, speed, loading time, the build in a sandboxed subfolder, README, credits.

Lead check after chunk 1a
Lead check after chunk 1b
Lead check after chunk 1c
Lead check after chunk 2
Lead check after chunk 3
Lead check after chunk 4

## Verification

Headless only, `scripts/chrome.mjs` (it refuses anything but the NVIDIA card), port 5210, one browser at a time, runs under two minutes, closed after. Other projects share the
card. Stills go to a folder outside the repo, never into it.

- `npm test`: pressures against the four known values, arrival grows with distance, crater height joins the ground without a step, layout (no overlaps, streets
  free, nothing on the square's middle), every triangle of the houses faces outward, parked cars on the right side beside the kerb, clock (same steps at every pace), damage plan
  (nothing stays without support, near houses fall, houses beyond 230 m stand).
- `npm run check`: on the card. Pause for 3 s changes no buffer while the camera moves; restart equals the first start bit for bit; running to 30 s at pace 1/16 gives the same
  state as at pace 1; no value that is not a number; no body rests in the air or under the ground; the cloud never touches its box; console clean.
- `npm run check -- --flicker`: 24 pictures in a row 1, 5 and 19 s after the hit, from three views: share of cloud points whose brightness goes up and down again by more than 14 of 255 in three
  pictures at most 2 %; paused, two pictures one second apart differ by less than 1 of 255 on average. At pace 1/16 too.
- `npm run check -- --camera`: a flight at houses, heaps and crater wall never ends inside.
- `npm run check -- --start`: ready in under 15 s, all requests inside the folder, from a subfolder in `sandbox="allow-scripts"`, one clear sentence without WebGPU.
- `npm run check -- --pace` (260 s of the event in at most 273 s at 60 pictures a second) and `--speed` (1920 x 1080, average at least 60 a second, 99 % under 22 ms, scale 1): only when
  the lead says the PC is free.
- `npm run look -- <folder> [--only=name]`: stills at fixed times and views, with strips of six pictures 1/30 s apart for the fall, the hit and the front.

**Realism list**, by looking at every still at full size and in crops, each "no" fixed or written down honestly:

1. Would a stranger take the calm evening for a photo or a good film shot?
2. Does the light of the fall feel dangerous: hard shadows that turn, sky and streets that answer, a trail with a body?
3. Is the hit torn, dark and fiery, with jets, and at no moment a smooth ball, ring or disc?
4. Does the cloud have lobes on lobes, folds in shadow, a lit rim, depth, and does it roll rather than slide or boil?
5. Is the front visible in air, dust, trees, tiles, glass and sea, in the right order by distance?
6. Do things have weight: heavy ones slow and short, light ones fluttering, nothing hanging, nothing sinking in, no pile that is too tidy?
7. Is the damage right for its distance and side, and do torn houses show real insides?
8. Do dust, shade and fire light change the town as they should: dim under the cloud, golden where the sun comes through?
9. Any surface over 2 m wide without detail at 3 m, any visible repeat, any flat sprite?
10. Is it still worth flying through at 60, 120 and 240 s?

## Risks

- **A cloud like cotton or like a game effect.** Most effort of chunk 2 goes there: detail that travels, folds in shadow, dark earth against fire.
- **Flicker and smear** of ray march, small pieces and TRAA: strips of pictures in every round, not only stills.
- **Speed**: cloud, march, two extra shadow lights and the town compete. Give up march steps first, then shadow size, then cells of the light volume; cells of the cloud last.
- **Loading** over 15 s because every house comes apart: write geometry straight into typed arrays, build in groups, measure early in chunk 1.
- **Light at the hit** hides poor detail or blinds for too long: judge stills at 0.05, 0.2, 0.5 and 1 s after the hit.
- **Public repo**: no private paths, names or e-mails in any file that is committed.

## Design notes for chunk 1

- Sun: azimuth PI - 0.3 (towards the sea, a little left), 6.1 degrees high in the picture, intensity about 11, colour (1, 0.62, 0.36), environment about 1.2.
- Lots: columns in x 84 to 112.5, 123.5 to 176.5, 187.5 to 234.5, 245.5 to 290.5, 301.5 to 330; rows in z between the streets of `ground/height.js`.
  Lots beside the main street face it, others the streets across. One row each at z -52.5 to -29 and 37 to 56.5 beside the square. A flat roof at x 187.5
  to 200, z 12 to 26 for view 3.
- Church in its own `church.js`: nave x 162 to 177, z -24 to -10, tower 27 m high, x 158 to 164, z -10 to -4. Fountain at (138, 14). Harbour z 92 to
  150, pier along z = 150.
- Pieces: `add` also takes `floor`, `bay`, `side`. One texture seed per building, not per piece, or split walls show seams. Panels per bay and floor,
  end bays reach the corner. Back and edge faces start 4 mm behind the front and are drawn in 12 mm at the corners of the house, so that nothing
  flickers against its neighbour.
- Lamp map: lanterns 4.5 m high, channels S = sum of I / (r^2 + H^2), offset x, offset z, lamp height, I about 120, no light through houses, shop fronts as
  weak lamps.
- Views, to be tuned by looking: 1 (402, 43.5, 22) to (150, 6, 0); 2 (318, 16.8, 2) to (150, 9, 2); 3 roof near (193, 22) to the square and the sea;
  4 (66, 4.4, 36) to (30, 3.5, 84); 5 (420, 110, -190) to (130, 0, 20).

## Outcome

### Chunk 1a (built, 2e35c05)

The town runs with a clean console, 127 buildings, ready in 5.8 to 7.8 s; 358 draw calls and 8.7 M triangles over all passes for one picture of the
still `close-harbour` at 1280 wide.
`npm test` (17 tests) and `npm run check` (keys 1 to 5, Space, T, R, H, W, drag, console, start time) pass. `docs/CREDITS.md` is there. Reported by
the builder, not yet checked by the lead.

New since 41ede71: a sun disc in the background only and a soft limit on the sea's glitter; `src/city/slope.js` plants the slope under view 1; views
3 to 5 moved (the old view 4 is the still `close-promenade`); exposure 1.0 and `AMBIENT` 1.45.

Still falls short:

- Squares, streets and roofs in shade are flat and grey until 1b adds lit windows and lamps; the square is empty without church and fountain.
- The glitter road shows even dashes and faint rays more than single glints.
- Far houses and hills are plain from view 5.
- Not tried by hand: `npm run dev`; sliding along houses is only tested without a browser.
- The pace, speed and start checks of the tsunami are still to come in 1c.

Names for later parts:

- `createLayout()`: buildings with `{id, family, floors, detailed, front, x0, x1, z0, z1, height, ground, foot, hall, weak, flat?}`.
- `src/city/street.js`: `CHURCH_PLOT` (x 155 to 179, z -27 to -2) and `FOUNTAIN` (138, 14), both kept free for 1b, and `facing(x, z)`.
- `createCity({scene, buildings, library, fields, sky, say})`, `fields = {chop, dust, lamps}`; the lamp map is empty until 1b bakes it.
- `createClock({onStep, onRestart})`: `time` (as drawn), `stepped`, `part`, `pace`, `setPace`, `advance`.
- `createFlight(camera, canvas, {groundAt, walls})`, `createWalls(boxes)`, `boxOf(b)`, `VIEWS` in `src/camera/views.js`, `createSea({tiles, chop, sky})`.
- `window.__meteor` as named above, plus `loaded` and `marks`; `runTo` does not wait for anything.

Learned: a builder reaches its limit at about one of these parts. Give it exact files and little to read.

### Chunk 1b, light

Lamp and shop light baked in one map, about a third of the windows lit, lit shop rooms and lanterns, a sea that does not tile with single glints and
dark hulls. `npm test` (22 tests) and `npm run check` pass; bake 0.4 s, ready 6.5 to 8.9 s, 358 draw calls in `close-harbour`.

- Names: `lampList(places, buildings)`, `bakeLamps(lamps, buildings, {sun})`, `LAMP_SIZE`; `b.shops` (filled by the city build, read by the bake);
  `windowLight(building, level, side, along)`; `KIND.glow`, `LIT` (added to a kind: a lit room); `createSea({tiles, chop, sky, boats})`.
- Anything electric must multiply `fields.lamps.on(xz)`; the lamp map, windows, lanterns, far windows and rooms already do.
- Short: shop rooms are bare seen straight on (goods stand on the side walls only); pools and windows hardly show from view 5; the glint grid is
  made for 1280 to 1920 wide, lives in screen angles and reshuffles while the camera flies; lamp light casts no shadow from trees, cars or posts.

### Chunk 1b, places

Church with bell tower, fountain, two cafe terraces, kiosk, market stalls, flower beds, plane trees, a pier with a lighthouse; fewer and weaker
lamps; sea glints now sit in cells on the water. `npm test` (28 tests) and `npm run check` pass, clean console, ready in about 8 s.

- Names: `writeChurch`, `writeSquare`, `writePier` (each gives `{writer, from, to, lights, blocks, walls}`), `CHURCH_ID` (-2, the church's
  `building`), `NAVE`, `TOWER`, `createMason` (walls with openings), `walkHeight` (ground or pier), `PIER`; `city.lights`, `.blocks`, `.walls`.
- `KIND.glow` things go dark with `fields.lamps.on`, as does the lighthouse (`materials/beacon.js`); the fountain's water runs on event time.
- Short: views 1 to 4 take 580 to 600 draw calls and 17 to 22 M triangles, over the 10 M aim (the new parts add about 15 calls and 0.2 M of it);
  a faint green fringe in the glitter near the horizon; paving on pier and square looks new and even; hedges and net heaps are weak up close.

### Chunk 1c, the fall

The fall runs from 12 to 23 s: way, light from a spot light with its own 4096 shadow, eye, head with 8 pieces, smoke trail, sky glow, a following camera and a flash at the hit.
`npm test` (37 tests) and `npm run check` pass, console clean. At 1920 x 1080 it adds at most 0.5 ms (7.5 against 7.0 from view 1), the trail alone 0.2 ms.

- Names: `script.js`: `HIT_AT`, `HIT_POINT`, `UP`, `headAt`, `passedAt`, `distanceLeft`, `lightAt`; `fall.trail.trailAt(p, time)` (TSL, x extinction per m, y heat), made by `createTrailField(noise)`; `createNoise()` (48^3).
- `sky.head` = `{at, toward, color, power}` uniforms; `exposureAt`, `flashAt` in `picture/eye.js`; `fall.dump()` is in `buffers()`; the light is `GAIN` 2.4 times the table so that lit walls come near white.
- The smoke is marched at half size (28 steps, jitter from interleaved gradient noise, not a blue noise picture).
- Short: before the hit view 1 sees the trail nearly end on, mostly above the picture, so the fat double band and its twin rolls hardly read; after it, from below, they read as one lumpy band.
- Short: the head in the flare is a small soft star, the pieces are dots with faint tails, the second road on the sea is faint.
- Short: view 1 looks toward the light, so its walls stay in shade; the asphalt's patches show as mottling; the trail ends some 100 m over the square and at 60 s looks like a cloud from view 1.
- Not watched in motion, only stills and a strip.

### Chunk 2a, the cloud

The fluid (128 x 160 x 128, box cell 1.4 to 7 m), its sources, first light and half size march are in; `npm test` (43) and `npm run check` pass, console clean.
A cloud step costs 1.3 to 2.2 ms and frames at 1920 x 1080 average 4.5 to 9 ms. Top above ground, from the probe: 12, 22, 72, 138, 210, 366, 460 m at 0.05, 0.2, 1, 3, 10, 30, 60 s.

- `createCloud` (`cloud/cloud.js`): `advanceTo(time)`, `over`, `probe()`, `sim`, `light`, `carve`. `sim.matter` (r light dust, g dark earth, b warmth, a glow) and `sim.velocity` (m/s) are `Storage3DTexture`s in the box `boxAt(sinceAt(sim.steps))` from `cloud/grid.js`.
- `light.map` (64 x 80 x 64): r sun optical depth, g open sky, b spread glow, a occupancy. `carve(p, matter)` in `cloud/march.js` returns (dust, earth, glow) with the noise tear: replace that one function for detail.
- Feed: dome, skirt, crater in `cloud/source.js`; 72 jets and 48 hot clumps in `blast/jets.js`; the head is held rolling by a ring force after `HEAD` in `grid.js` (a thermal alone smeared into a column). Steps lengthen: 1/60, 1/30, 1/15, 1/8 s.
- The fire lights the town from 22 m over the crater (`fireAt` in `script.js`); the flash is over after 0.05 s.
- Short: jets end in round dark knobs; from 10 s the lobes read as noise blotches, not rolling cauliflower; late on it is a soft column more than a ring on a stem; the lean with the wind barely shows.
- Short: inside the cloud it is a flat brown fog; view 1 is swallowed by about 60 s; heights run under target at 0.2 and 60 s, width over at 10 and 30 s; not watched in motion.

### Chunk 2b, the look of the cloud

The noise rides on two carried displacement volumes (`cloud/flow.js`, `drift` in `sim.js`), renewed with the logarithm of the age; size and place are fixed per cycle, or lobes swim as the box grows.
`cloud/surface.js` turns the matter into a level that a 128-cell billow volume (made on the card at load) cuts into; a gain after 14 s keeps lobes while the fluid thins out.
Light: three carved samples to the sun plus one above, the coarse volume beyond 6.4 cells. Fire is a temperature from depth and carried smooth noise, with soot veils and cracks.
First moment: `blastAt`, a high far-reaching lamp, a haze glare, and an eye that stays open after the hit.
`picture/air.js`: trail and dust share one half size layer with its own history, laid on after `traa`; inside the box the trail is marched with the dust.
1920 x 1080: 5.4 to 10.5 ms in every view at 24, 31 and 51 s. New volumes 16 MB. `npm test` (47) and `npm run check` pass; flicker at most 1.83 %, paused 0.41 of 255.
The older pictures-compared checks read the canvas black and passed blind; they now read it through `toDataURL` and refuse a black picture.
Short: late cloud (81 s) is a pale creamy mass with soft large lobes; view 1 is a heavy dark wall with weak gold rim, near black on its right by 31 to 51 s.
Short: jets are still smooth strings of beads; inside the cloud depth is faint; a mottled pattern over the sea before the hit comes from the sea and head glow, not the trail.
Short: the flame has dark outlines in places like marble; not watched in motion, only judged from stills and the flicker numbers.

### Chunk 2c

Wind aloft (3.4, 0, 2.6) leans the head (`headDrift` in `cloud/grid.js`); skirt, narrow stem and wide head are held by `beyond` in `cloud/source.js`.
A torn earth curtain and 104 jets with 3 to 5 clods feed until 8 s. A radial pull is mostly cancelled by the pressure solve, so shape is trimmed by settling.
`cloud/shade.js`: a 160 x 160 sun map over 1000 m, set as the sun light's `colorNode`; the sky is dimmed by a disc through `scene.environmentNode`.
`camera/film.js`: untouched views 1 and 5 draw back and return, 2 to 4 tilt and shake. Flicker passes (roof at 22 s 1.89 % of 2 %).
Short: view 3 is inside fire at 22 to 24 s; at 3 s earth covers nearly all the fire; head 540 to 570 m and wider than asked at 60 s;
late veils are pale and still hide the middle at 100 s; the shadow is faint on flat ground; the skirt is weak after 40 s; not watched in motion.

### Chunk 2d

The body is held (`cloud/body.js`); the noise follows the fluid only 15 to 50 % and its phase rate is tied to the ring's turn; the stem thins from the ground up; late veils; lobe light in `march.js`; view 1 films from further inland.
At 51 / 81 / 121 s the head is 301 / 359 / 488 m wide, tops 388 / 524 / 578 m, filled 1.00 (`cloud-head` in the page check). 1920 x 1080: 5.7 to 8.8 ms in views 1 to 5 at 31, 51, 81 and 101 s.
View 3 at its new place made far tile roofs crawl (flicker 2.05 % at 22 s): the row steps are now lit as the tiles (`city/roofs.js`), 1.45 %.
Short: the rim is barely seen to roll; pictures in motion are a little softer than still ones; the head is 488 m at 121 s; the town is small on view 1 at 150 to 190 s.
Short: on view 4 at 51 and 81 s the dust ends below in a ruler-straight edge above the street; on view 2 and 3 at 81 s it is a flat brown wall with little shape; on view 3 at 51 s the stem shows upright streaks.

### Chunk 2e-1

The crater (`blast/crater.js`), the middle gone, lamps out with the front, 160 torn slabs, 900 stones and clods and 26 blocks (`city/ejecta.js`, 48,612 triangles), thrown earth on what faces up (`materials/dusted.js`), lit fresh earth.
74 tests; `npm run check` passes with `strike-restart` and `crater-floor`, ready in 9.0 s. 1920 x 1080, views 1 to 5: 5.2 to 6.0 ms at 31 s, 3.7 to 5.6 ms at 110 s, on a card other programs shared.
The page check's compare of piece and plant buffers was empty (an ArrayBuffer is `{}` in JSON) and passed always; it reads them now.
Short: the camera walks into slabs and blocks; few blocks lie on the floor; big stones show flat facets close up; upright streaks on the walls; lamps going out show only on shaded fronts, the flash hides the rest; not watched in motion.

### Chunk 2e-2

Dust in the streets: a flat flow on 256 x 256 cells of 2 m held by the houses (`cloud/street.js`, `street-map.js`, `street-phase.js`), marched into the half size layer (`street-march.js`).
It has lobed creased skin, soft swells and tongues seen from afar, a haze over the lanes and rags ahead of the wall; the march's jitter no longer leaves woven dots.
Settled dust is kept on the same grid and greys the town (`materials/dusted.js`); the big cloud follows the slope of the ground; the dust ends raggedly at the border of its grid.
The streaked column at the wall's side came from the carried noise: tens of metres of displacement in wet cells and none in dry ones beside them. Dry and thin cells now borrow it from 4 cells round.
The sideways read of the map made sharp cones of its own and is gone. Instead the depth slopes down beside dry open ground and the map is read through still lumps of up to about 4 m.
86 tests; `npm run check` passes with the settled dust in the restart compare, `dust-cleared`, `dust-stays` and `dust-laid` (0.81, 0.49, 0.19 at 60, 150, 230 m at 200 s).
Flicker at most 1.67 % (1.47 before the last fix, limit 2). Picture time against the version before the fix, same card load: -0.3 to +0.3 ms in views 1 to 5 at 31 and 60 s.
The wall reaches view 2 after 7.7 s. The layer costs at most 1.4 ms.
Short: view 1 is not yet one sea of haze over the lower town; inland veils in view 5 are faint; the lower face of the wall in view 2 is dark at 36 s and its rags ahead hardly show;
close to the camera the wall's side is a soft rounded bulge with little fine detail. No check for the streaks: no number from the page tells them from the dust's own shape.

### Chunk 2e-2d

The head only widens: 284, 358, 399, 440, 461, 484, 487, 471, 468, 472 m at 36, 40, 45, 48, 51, 54, 57, 60, 70, 81 s (before it fell from 359 to 282).
The seam in the trail came from two formulas for light and an order of layers that flipped at the box's outline; `smoke-seam` checks it.
From about 95 s the old head is torn in the lookup (`tornAt` in `cloud/surface.js`): layers slid and stretched along the wind, with gaps, lumpy cores and thinner ends; at 200 s thin veils are left.
The march and the trail's box reach past the fluid's box by `margin`. A column along the stem's line is spared and topped up (`cloud/sim.js`), so a thin broken stem leads to the town until about 150 s.
What combed the cloud into hair: fine noise in the shifts of the lookup, and the carried noise's drift read at the shifted place. Shifts are broad sine waves and drift is read unshifted.
`npm test` (87) and `npm run check` pass, flicker at most 1.61 %. Picture time at 31, 60, 130 s at most 0.4 ms over the version before, on a card other programs shared.
The trail's weave of dots: the shared `jitterOf` gave the same grain, so the trail keeps its own jitter.
Short: from 110 to 120 s a rounded tail stands out on the upwind side; late veils look soft, like motion blur, more than frayed; the shadow map is not torn
(late the shadow falls far inland of the town); the flicker check ends at 40 s, so the veils' flicker is not measured. No check for the tearing: it is judged by eye.

### Chunk 2e-3a

The picture is bent by the front (`picture/shock.js`), with a fine bright and dark line, a faint one along streets and roofs and one jolt of the camera as it passes.
`wave-runs` finds it bent most at 94, 122, 158 m from the hit with the front at 96, 124, 162 m.
The mist (`cloud/mist.js`) is two thin shells met where the ray crosses them, without a march: a march gave stripes across so thin a skin, and cell noise drew cauliflower.
Within some 200 m of the eye it takes larger, unwarped forms and is weaker, because there the warped noise showed as curled ghosts.
The skirt (`cloud/skirt.js`) is not marched either: four slices are laid along the ray just before what it hits, roofs told from walls by the slope of the surface.
The first version, sampled by the march's steps behind a hard threshold, drew flat brown stains.
The picture is all white until 21.03 s; at 21.10 s about 1 % of it is (3 % looking down the streets at the hit).
`npm test` (92) and `npm run check` pass, flicker at most 1.75 %. Picture time at 21.8 s: the bent picture, mist and skirt together cost 0.11 to 0.20 ms, nothing at 24.5 s.
The picture at 21.6 s reached at pace 1/16 differs from pace 1 by under 0.8 of 255.
Short: from above the skirt is a soft sheet in which neither puffs nor streaks can be made out, and the line that runs outward is faint there; in view 2 it shows
at the house feet much more than on the road close by; its top along the houses is fairly even; the mist is faint from above and a pale even veil from the terrace.
No check for the looks of skirt or mist: they are judged by eye.

### Chunk 2e-3b

Plants (`blast/sway.js`, `city/swaying.js`): a damped swing as a formula of the time since the front came, palms bow and stream, crowns lag, undersides are paler. Lamps, poles, road signs
and wires tremble in the vertex stage (`materials/shaken.js`). Sea: a ragged dark band with torn spray runs out with the front, rougher and duller water behind it.
99 tests and the full `npm run check` pass, flicker at most 1.83 %. Picture time as before this part (6 to 7 ms at 22 s, 1920 x 1080), plants 0.4 ms of the processor at 22 s.
Short: moored boats do not rock; there are no hanging shop signs to swing; in views 1 and 2 the trees lean along the line of sight; view 5 shows only a sliver of the band.
Faint upright streaks of light stand over the water near the harbour at 21.6 to 22.2 s. The picture at pace 1/16 was not compared with pace 1 after the hit for this part.

### Lead check of chunk 2

Stills of all views from 11 to 200 s and strips looked at, all checks run again. Played live the picture stood still for 273 ms at the first hit, because its passes were built only then:
half a second of the strike is now drawn once while loading, and `first-hit` checks it (16 ms). Live 99 to 129 pictures a second from 17 to 39 s, ready in 9.3 s, no request to the outside.
While the owner's build is served on port 5210, checks run with `METEOR_PORT=5211`.

### Chunk 3a-1, half done, and the earlier hit

Walls of heap and torn houses are cut at a line by distance and what is above it goes with the front (`src/damage/`, 992faca, 8c07beb). 33,594 pieces of houses, 3.50 million corners, about 1.1 s more writing time.
104 tests and, with the earlier hit, every part of `npm run check` pass on the torn walls. The pictures before the hit against those of the version before were not taken again after the last two edits.

Wrong in the pictures at 200 s: heaps are neat rectangles with brown floors, like pits (rubble or dust has to lie there); break lines are too regular (saw teeth on timber, neat steps on masonry) and corners hardly
stand higher; in the lane view a tall frame like a shelf stands at the right edge. Short: falling boards have no underside, shards share the corners of their sides, shards of heaps are up to 3 m.

**The owner's second look**: sky and smoke are fine, but the meteor has to be clearly coming within 3 s of the page being ready. Built: **`HIT_AT` went from 21 to 8**, the way of the fall is unchanged.

- The star lights up from 0.3 s (`FIRST_SEEN`), the camera rises with it in the first 1.6 s and is back 0.5 s before the hit. Every other time counts from `HIT_AT`, in the checks and the stills too, whose limits stayed.
- The early light is stronger: 3.2 at 5 s to go (was 1.2) and 0.6 at 7 (was 0.15), so that at 3 s it is a small comet that already brightens roofs. A test in `tests/fall.test.js` keeps it so.
- The thin glowing tail of the head took its age modulo 100 s, which turned the part from before the start into the hottest one.
- `scripts/chrome.mjs` builds into a folder for each port, so that parts of the check can run side by side (`METEOR_PORT`).

He asked for the button "90 minutes later" too: an early look at it (3d) comes as soon as 3a stands, even with part of the damage.

**The pits are now mounds of rubble** (47b4d2f, `src/damage/rubble.js`, `rubble-mesh.js`, `debris.js`): a height for every place on one lattice of 0.5 m over the town, a skin over it, and wall pieces, bricks, tiles and boards that
lie on it. It rises within 1.5 s behind the front; the camera walks on it.

**What is left, in this order** (the owner's third round: smoke of higher quality and without the last glitch, fire, a meteor that sheds glowing pieces, physics checked against sources, the button):

1. Part A of the rubble, `docs/plan-rubble.md`: straight and steep sides, pieces as instances, loading time.
2. The smoke, `docs/plan-smoke.md`.
3. Part B of the houses: break lines uneven at several sizes, with long slopes, notches down through windows, single blocks and splintered boards that stick up; corners and junctions clearly higher than the walls between, in heaps only a few
   stumps of 2 to 4 m; furniture of torn houses only in their sheltered far part, never standing free; undersides for falling boards if the corners allow it. Still one height per place, so that nothing can hang.
4. Glowing pieces shed on the way down, fires (3e), then the button (3d), after the physics table `docs/physics.md`.

### After the owner's first look

He saw a scale pattern in the sky round the meteor, smoke that trembles, and asked for a fast forward to 1 to 2 hours after the strike: smoke gone, some fires,
damage in rings round the crater, ultra realistic. Order: the two faults (done here), the houses of chunk 3, then the fast forward to one fixed moment by a
labelled button. The damage plan of chunk 3 has to serve it: its end state must be reachable at once, without playing the way there.

- *Scales and an arc in the sky*: the noise that tears the head's core also scaled its halo, which reaches over half the sky, and the halo ended hard at a cone. *Dark wedge*: the glow
  of the air was drawn behind the smoke of the trail only. Now only the core is torn, and the glow lies before the smoke too (`glowToward` in `picture/sky.js`).
- *Trembling*: the fluid steps 15 and later 8 times a second, and what was shown of it between two steps ran on and snapped back. The noise's shift is now given back by the way
  to the last step, the matter passes from the state before (`sim.before`) to the last one, and all formulas take the time of the picture. In the street dust that correction had the wrong sign.
- *Combed edges*: in moving smoke the history was given up before the jitter had evened out. `resolve` in `picture/air.js` first takes nine neighbours together, asks all
  nine where the dust is, and follows the speed of the lobes instead of the fluid's.
- `steady` in `npm run check` has a check for each (`sky-smooth`, `trail-lit`, `smoke-even`, `smoke-uncombed`), all four fail on the version before. The flicker check had missed the trembling because it ended at 40 s,
  before the steps get long, and never compared pictures with and without a step.
- Lead check: 99 tests and the full `npm run check` pass. A picture costs at most 0.6 ms more than before (old and new build in turns, 1920 x 1080, views 1 to 5 at 31 and 60 s).
- Loading had crept to 13.4 to 15.5 s. The scene's pipelines are now built side by side (`compile` in `picture/pipeline.js`), the cloud's while the town is written: 10.8 to 13.7 s in the same kind of run.
- `picture/scale.js` is no source of a glitch every second: it takes at most three steps down, and each step it takes back raises its own limit by 15 %.
- Seen, for chunk 5: at 58 s from view 5 the cloud has crisp lobes right beside soft ones.

### Design of chunk 3 and of the later moment

This replaces "Bodies on the card" under Damage above and the order of chunks 3 and 4. The strike is always the same, so **nothing is simulated while it runs**: where each part
goes is worked out once while loading, in plain code, and each part then moves by a formula of the exact time. Pause, pace, restart and the jump to the later moment
then need nothing of their own, and "nothing hangs in the air" can be proved by a test.

Today: 127 houses (40 within 90 m of the hit, 44 to 150 m, 32 to 190 m, 11 beyond), 16,852 pieces, 2.87 million corners, written in 1.6 s. Budget for all of chunk 3:
50,000 pieces of houses, 4 million corners, loading at most 2 s longer. Ready has to stay under 15 s on a shared card.

**3a, houses with insides that are torn.** The fallen parts simply vanish as the front passes; 3b lets them fall.

- `src/damage/fate.js`, pure: `fateOf(b, buildings)` gives `ring` (heap, torn, stripped, cracked), `arrival`, `away` (direction from the hit) and `standsTo(x, z)`: **the height to which
  its walls stand at this place**. One height per place, so that no wall can stand on nothing. By pressure at the place (kinds one ring weaker if of timber, 0.8 of the pressure behind a
  higher house nearer the hit): heap 0 to 2 m, torn from nothing on the side of the blast to the full height at the far side, stripped and cracked all of it. Plus uneven by 5 m and by 0.7 m,
  and more at corners and where inner walls meet, because corners are what is left of real ruins.
- `src/damage/shatter.js`, pure: `shatter(ring of points, seed, size)` cuts a convex plate into convex shards with random lines, 0.4 to 2 m, none thinner than 0.15 m. A wall with an opening is
  first cut into plates around it. Masonry is cut along courses of 0.075 m and steps of 0.25 m at the line where it stands, concrete along a rough line with bent bars sticking out.
- Only what falls is cut up; what stands stays one body. Every wall of a detailed house gets its thickness (0.22 m), an inner face with paint or paper of its room, and brick, timber or concrete in the break.
- Insides on every floor: floor plates (timber on joists in houses, 0.2 m concrete in blocks), ceilings, two to five inner walls with doorways, a stair, little furniture. A floor plate stands where walls or
  columns carry it on two sides at its height, else it hangs down from the side that is left, or falls. Blocks have columns and beams: the frame stands higher than the infill, whose panels go one by one.
- Roofs: heap and torn lose them with the walls below; stripped lose the covering in patches, more on the side of the blast, so that battens and rafters show; cracked lose single tiles.
- Before the hit no picture may differ from today's but by hidden faces: no cracks, no lines, no bright points along cuts.

**3b, they fall and lie.**

- `src/damage/paths.js`, pure, and the same formula for the card: `poseAt(path, since)` from let-go time, start speed, drag, spin, landing, one or two small hops, rest place and rest turn.
  Flight is the closed form with linear drag, so that any time can be asked for. A compute pass writes the places of now and of the picture before into the buffers `pieces.js` reads today; past the last landing it does nothing.
- `src/damage/heap.js`, pure: a height map of 0.5 m over the town. Parts are laid in the order in which they land; each comes to rest on the height it finds, tilted by its slope, and raises it. So piles are
  real piles, their end state is known at once, and every part lies on something. The camera walks on this map.
- Let-go: front plus 0.02 to 0.3 s for walls that face the blast; a part whose support goes follows 0.05 to 0.4 s later, floors from below, over 1 to 4 s for a house. Walls near the hit fly outward, those of torn houses
  fold and slide. Heavy ones short and slow in turning, no two alike.
- Between the parts: a skin of fine rubble on the height map (brick, plaster dust, splinters), growing as the heap grows, and 20,000 loose bricks, beam ends and lumps as instances. Falling houses feed the street dust.
- Tests: no part ends in the air or more than half under the heap; none ends inside a standing wall; end state at `since` = 5400 equals the one at the last landing; plain and card formula agree within 1 cm.

**3c, glass, tiles, cars, trees, street.** Same formula, smaller parts. Glass of every window inward to about 600 m, tiles in rows, doors, shutters and signs down or hanging from one hinge, awnings torn; cars near the hit
rolled, burnt and on roof or side, further ones shoved and dented, without glass; trees without leaves on the near side, broken or burnt near by; lamp posts bent away; papers and leaves drifting down.

**3d, one and a half hours later.** `LATER_AT` = hit + 5400 s. A button "90 minutes later" and the key L, reachable at any time, also before the hit; there the button reads "Back to the start" and restarts. Views, flight and pause work as always.

- The clock jumps and its steps no longer reach cloud and trail, which are gone. Dust that settled comes from the flat simulation alone, run ahead to 230 s behind a fade to dark and back of about 1.5 s in all.
- Light: the sun is six degrees or more under the sea. A last band of orange to green over the water where it set, deep blue above, first stars, a moon two days before full 20 degrees up over the hill, which
  gives long soft cool shadows. Own sky by formula, own small environment made while loading, exposure of a night eye: the ruins must be readable in every view without a fire near.
- The town is dark. Only the far row of lamps and some far windows are lit, where the front was weak.
- **Rings that can be seen from views 1 and 5**: bare damp crater with a faint red in its cracks and a little steam; thrown earth in rays; a scorched, flattened ring; torn houses that all lean away; stripped roofs; dust on everything, less and less.

**3e, fires.** About 25, placed by the damage (cars, torn timber houses, roofs, broken shops), most burning at the later moment, some down to embers. Flames with depth by a short march in a small box, not flat pictures; thin
smoke that leans with the wind, lit from below; sparks; their light baked like that of the lamps (`city/lamps.js`) and flickering. From 24 s on they burn in the first evening too.

Then the owner looks again, with the button. Sound and the rest of chunk 4 follow.

### Lead check up to 2d

Parts 1a to 2d are checked by the lead: 62 tests and `npm run check` run again, contact sheets looked at. The evening, the fall, the hit and the cloud up to
three minutes are good. What is missing is everything on the ground: from the street the cloud stands behind untouched houses. That is 2e, in three parts, each by
a fresh builder, in this order.

**Faults for the last round (chunk 5):** green fringe in the sun's glitter far out on the sea (also in the bloom), mottled pattern over the sea in the last tenth
of a second before the hit, small head in the flare, paving on square and pier too new, asphalt patches like puddles in hard light, flicker at 22 s close to
its limit, rim of the cloud barely seen to roll, streaks in the stem from view 3 at 51 s, town small on view 1 at 150 to 190 s.

### Design of 2e

One place holds what the strike does by time: `fields.strike`, uniforms set once per picture from the exact time: `since` (seconds after the hit, -1 before), `front`
(radius of the front in m, 0 before). Everything below reads these, so pause, pace and restart need nothing of their own. Restart gives the first state again bit for bit.

**2e-1, the numbers, the crater, the middle gone, the lamps out**

- `src/blast/blast.js`, pure: `pressureAt(r)`, `speedAt(p)`, `arrivalAt(r)` and its inverse `frontAt(since)` from one table integrated outward from 6 m, `windAt(r, since)`
  and `overAt(r, since)` (Friedlander, longer weaker negative phase). Tests against the four known values above, arrival grows, inverse holds.
- `src/blast/crater.js`: `craterAt(x, z, since)` in plain code and as a shader function that agree within 2 cm: rim radius 28 m, uneven by 12 % with angle, 11 m deep,
  slumped terraces in the wall, rim 3 m high, outside falling as (28 / r)^3 with radial ridges and lumps, to nothing at 46 m; grown in 1.6 s with an overshoot of the
  rim that settles. Below r = 46 m the flat ground is cut out in its material from the hit on, and a round patch (rings close together at the rim, at
  most 60,000 triangles) stands there with the same material plus fresh earth. It casts shadows, because the low sun on the rim is what makes it read.
- Fresh earth: dark, damp, clods and stones at two sizes, paler layers in the wall, the bottom glowing in cracks for about 40 s. About 160 torn slabs of asphalt
  and paving stick out of the rim at angles, about 900 stones and clods lie from 24 to 90 m, dense near the rim, all as fixed geometry that shows from 1 s on (dust hides it then).
- Thrown earth on everything that faces up: rays, dense to 60 m and torn into patches and streaks out to 130 m, laid down between 3 and 9 s, in `dusted`, so that ground, roofs,
  cars and leaves share it.
- Gone at the hit: every piece within 34 m, the whole church, all of the square's things, its trees, cars, lamps, cafe tables, the fountain's water, their blocks for the camera and their
  shadows. The camera stands on the crater's ground (`walkHeight` with time).
- Lamps, signs and lit windows go out house by house as the front passes, a third of them flicker for up to half a second first. Beyond 330 m they stay on.

**2e-2, dust in the streets**

- `src/cloud/street.js`: a flat simulation, 256 x 256 cells of 2 m, middle at the strike, over town, beach and harbour: thickness, speed (2), load. A heavy layer: pushed by its own
  thickness, slowed on the ground, held by houses (from the layout, half cells kept open so that every street and alley lets it through), takes in air, settles. Fed at the crater edge for 5 s at about 28 m/s
  and 6 to 14 m thick, uneven by angle and in surges, and a little by the foot of the big cloud until 40 s. A wall 5 to 15 m high reaches view 2 (170 m) after about 9 to 12 s, slows, stays as haze, thins over two minutes.
- What settles is kept in a map that replaces the empty one in `dusted.js` (`DUST`): it greys everything it lay on, more near the strike.
- Marched in `march.js` or a file beside it into the same half size layer, 20 to 28 steps in its own slab of air over the ground: billowing front with a steep lobed
  face, ragged top, thin veils behind; noise carried by its own speed (two sets in turn as in `flow.js`); sunlight through the shade map, dark at the foot, gold where the low sun comes along a street. The camera
  can stand in it: soft, about 25 to 40 m of sight in the thick of it.
- The big cloud follows the ground: today its floor is one height, so that toward the sea it ends in a straight edge 3 m above the street (view 4 at 51 and 81 s). Shift the lookup by the slope of the town near the ground.

**2e-3, the front in the air, and what it moves**

- In the last pass, before the bloom: where the ray grazes the half ball of the front, and nothing nearer hides it, the picture is bent (up to about 14 pixels at 1080 lines near the strike,
  weaker by pressure), with a thin bright line and a darker one inside. Never a drawn ring: uneven strength, gone by about 900 m.
- Mist dome: thin, torn, white to gold against the sun, between 60 and 260 m, 0.25 to 1.3 s after the hit, drawn in the dust layer.
- Skirt: dust jumps up 1 to 3 m from streets, roofs and beach as the front passes, for about 2 s, fed into the street dust and as short puffs.
- Trees bow away from the strike as the front reaches them, swing back past upright and calm down in 4 s (`city/bending.js` has the bend), leaves lighter from below. Lanterns, wires and signs tremble.
- On the sea a dark, rough band runs out with the front, 15 m wide, with a paler line of spray behind it to about 500 m, then fades.
- Strips of six pictures 1/30 s apart from views 1, 2 and 4 prove that it runs outward and hits near things first.

**Then the lead's check of the whole chunk 2 and the owner's first look.**

### State of 2e, and what comes next

2e-1 is built and checked. Of 2e-2 the simulation (`cloud/street.js`, `street-map.js`, `street-phase.js`) and its picture (`street-march.js`) are built, 83 tests pass, the builder's last
`npm run check` passed (flicker at most 1.21 %), the layer costs at most 1.4 ms. The lead has not yet judged the last pictures.

1. **Sheets and a look by the lead**: views 1, 2, 4, 5 at 24, 27, 31, 36, 45, 60, 90, 130 s and strips in motion. Known: view 1 is not yet a continuous sea of haze over the lower town, inland veils in
   view 5 are faint, the lower face of the wall in view 2 is dark at 36 s, its rags ahead can hardly be seen, a faint weave of dots in the big cloud's fire while the clock runs.
2. **2e-2c**: settled dust kept in a map and shown by `dusted.js`; the big cloud follows the slope of the ground (straight edge in view 4 at 51 to 81 s); Outcome of 2e-2.
3. **2e-3** as designed above. Then the lead's check of chunk 2 and the owner's first look on port 5210.

**The lead has now judged the pictures of 2e-2** (views 1 to 5, 24 to 200 s, and strips in motion). Good: the wall in the street, the haze after it, the
shore, views 3 and 4, the cloud up to 45 s. The rest of chunk 2 is built in these parts, in this order, each by a fresh builder:

**2e-2c, the dust meets the town**

- *Settled dust.* `street.js` keeps what settles (its own channel or buffer, cleared by restart, in the probe and the restart check). It replaces the empty map in `dusted.js`:
  channel r is dirt, channel g stays free for the scorch marks of chunk 3. Same `GRID` as the street dust, no second grid. From about 30 s on it greys streets, roofs, cars, sills
  and leaves: about 0.8 at 60 m from the hit, 0.5 at 150 m, 0.2 at 230 m, nothing past 300 m, patchy at 2 to 10 m, more on flat faces than on walls, along kerbs and in corners
  a little more. At 200 s in views 2 and 3 the town must look as if it lay under fine dust, and not painted in one tone.
- *The big cloud follows the ground.* Its floor is the one height `FLOOR`. Shift the height at which `surface.js` and `march.js` look the cloud up by (land height - FLOOR), fully near the
  ground and fading out by about 70 m up; `street.land.r` already holds that height. No straight edge in view 4 at 51 and 81 s, none at the crater.
- *Edges of the street dust.* (a) It stops along the border of its 512 m grid as with a ruler (view 5 from 48 to 70 s, the corner at x 400, z 260): it has to thin out raggedly over the last 50 m or so.
  (b) From 26 to 28 s in view 2 the side of the wall that runs into the street across is a smooth pane like glass, in front of the blue house: the place where the map is
  read has to be pushed about by the lobes (some 3 to 6 m, steady in time), so that the rim of the dust is lobed too.

**2e-2d, the cloud in the sky**

- *The head shrinks.* In view 5 it is a wide cap at 40 to 45 s and a fist half as wide at 54 s, because `trim` in `body.js` cuts what reaches beyond `BODY` in `grid.js`. A real cap never gets
  narrower. Measured width at 36, 40, 45, 48, 51, 54, 60 and 81 s must never fall by more than 4 % from one to the next, with a check for it, and the rim keeps hanging over the stem.
- *A seam in the trail of smoke*: one upright, straight edge with a step in brightness (view 5 at 48 to 60 s, left in the picture at about x 205, y 350 to 500 of 1920 x 1080 at 54 s).
- *From 120 s on the cloud is one blurred spot* far off from everything (views 1 and 5 at 130 and 150 s). It should be torn into several long veils with structure at more than one size, drawn out downwind, and
  a thin remainder of the stem should still lead down to the town.

**2e-3a, the front in the air** (picture bent, mist dome, skirt) and **2e-3b, what it moves** (trees, lanterns, signs, ring on the sea): as designed above.

Then the lead's check of chunk 2 and the owner's first look on port 5210.

Also open: `runTo` in `main.js` never returns for a time that is not a whole sixtieth of a second; the wall reaches view 2 after 7.7 s and not 9 to 12 s, which is fine if it looks right.

Ways that worked: one fresh sonnet high builder per part, a brief with exact files, numbers and a contact sheet of the present state. A part of more than three
different things fills a builder's memory.
