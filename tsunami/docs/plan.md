# Tsunami: a live three.js scene

Helper: opus high (the owner asked for Opus 5.6; realism needs judgement)

The owner's words: "how tsunami would affect the city and how much damage would it do, showing in
high quality detail with an ultra realistic physics and interactive free floating camera", "close-up
shots and highly ultra-realistic shots", "live scene in browser, interactive camera, pause/continue",
"build up the tsunami simulation as well in code, all three.js, ultra realistic", "no Blender".

**Realism is what the owner judges. Boxes with a blue plane is a fail.** Fewer streets in high detail
beat a large plain city. Decided: an invented coastal city, no real place.

## Goal

On http://localhost:5200/ a two to three minute event plays by itself: a calm beach, the sea draws
back, the wave arrives and breaks, water runs up through the streets, things break and float, water
flows back. Pause, continue and restart work at any moment. The camera flies freely with mouse and
keys, also while paused, with ready viewpoints on number keys. The water is a real simulation on the
graphics card and the damage follows from it.

## Out of scope

- Sound, a rendered video file, a public page, posts, any `git push`, slow motion, scrubbing, menus.
- People or bodies: none in the scene, not even far away or on signs.
- Blender, downloaded or generated 3D models. **All geometry and animation is three.js code.**
- `media/`, the other tools in this repo and its root files, and the reference project named in the
  hand-off (read only: look at how it does things, never copy its code).
- A WebGL fallback: without WebGPU show one clear sentence.

## Files

Everything in `tsunami/`, plain JavaScript modules, each under 800 lines.
Exact version `three@0.188.0`, `@dimforge/rapier3d-compat` (Apache-2.0), dev: `vite`, `vitest`,
`playwright`. Import three only from `three/webgpu`, `three/tsl` and `three/addons/...`.
Own `.gitignore` for `node_modules`, `dist*`. Look up current three.js usage in
`node_modules/three/examples/jsm` and in Context7 (`/mrdoob/three.js`), not from memory: the names are
`RenderPipeline` (not PostProcessing), `pass`, `mrt`, `traa`, `ao` (GTAONode), `ssr`, `bloom`,
`CSMShadowNode`, `instancedArray`, `Fn().compute()`, `getArrayBufferAsync` with `ReadbackBuffer`.

| Folder | Job |
|---|---|
| `src/main.js`, `src/ui/`, `src/camera/` | start, small bar, free flight, viewpoints |
| `src/event/` | the one clock and the sea level script |
| `src/ground/` | one height function for sea bed, beach, streets, hill: the only source of truth |
| `src/water/` | solver, dressing fields (foam, mud, wetness), surface mesh, far sea, spray |
| `src/city/` | layout, buildings from parts, street furniture, plants, signs |
| `src/cars/` | the car bodies |
| `src/damage/` | rigid bodies, buoyancy, what breaks when |
| `src/picture/` | sky, sun, shadows, passes, grading |
| `src/materials/` | shared materials, all of which know about wetness |
| `public/textures/` | CC0 files only, at most 40 MB in all, listed in `docs/CREDITS.md` |
| `scripts/look.mjs`, `scripts/check.mjs` | stills and measurements in headless Chrome |

### Space and time

Metres, y up. `+x` is inland, `z` runs along the shore, mean sea level is y = 0. Simulated area about
900 m by 600 m: roughly 350 m of sea bed (down to about -9 m), 60 m of beach, a promenade wall at +2.5 m,
city streets rising gently from +2.5 to about +6 m over 350 m, then a hill that ends the flood.
Beyond it, only for the eye: the sea to the horizon, headlands at both sides, a hazy hill with trees
and simple houses.

One clock, `event time`, advanced in fixed steps of 1/60 s with the solver sub-stepped inside. Pause
stops the clock and everything that hangs on it (water, bodies, spray, palms, clouds); the camera and
the picture go on. Restart puts every buffer and body back without a page reload. No `Math.random`
or wall-clock time in anything that moves: seeded numbers and event time, so two runs match closely.

Rough script: 0-14 s calm with small real waves washing the beach; 14-38 s the sea draws back about
150 m and bares wet, rippled sea bed, rocks, weed, small boats lying over; 38-52 s a white line on the
horizon grows into the wave, 7-9 m at the promenade, and breaks over the bared bed; 52-105 s the
flood runs up the streets, with a second surge; 105-160 s it drains back to sea and leaves mud, wrecks and
puddles; then it stays, still draining, until restart. Tune the times to what the solver does, by
changing the sea level script and never by faking the flood.

### The water model

2D shallow water equations (h, hu, hv) over the ground height on a 0.5 m grid (about 1800 x 1200), in
storage buffers, as compute passes: hydrostatic reconstruction (Audusse), slopes limited with minmod for
second order, HLLC fluxes so sideways speed survives and eddies form behind buildings, implicit
Manning friction (rougher among the houses), two-stage time step, CFL at most 0.45 at 22 m/s. It must be
well balanced (a lake over bumpy ground stays still), never give negative depth, and stay finite.

- **Buildings stand in the water as raised ground**, cell by cell, so flow piles up in front, squeezes
  and speeds up between them and leaves wakes. When a building gives way its cells drop to rubble height,
  over about a second.
- **Sea edge**: the script sets the incoming wave through the outgoing Riemann invariant, so waves
  leaving are not reflected. The side edges let water out. Small swell comes in through the same edge.
- **Dressing fields** moved with the flow on the same or half grid: foam (made where the front is
  steep, where flow hits walls and where it shears; fades), mud (picked up from fast flow over sand and
  soil), turbulence. Kept per cell: highest water reached, time since last wet, mud left behind.
- **Copy for the processor**: a 2 m version of level, depth and velocity read back without waiting,
  a few steps late, for the rigid bodies and the damage.

### How the water looks

This is where such scenes usually fail, so in this order:

1. **Edges.** The drawn level in dry and wall cells is taken from wet neighbours (a few widening
   passes), so the surface runs *into* ground and walls and the depth test cuts a clean line. It must
   never climb walls, show 0.5 m stair steps, or leave gaps. Thin sheets fade by depth.
2. **Shape.** Drawn as patches that get coarser with distance, without cracks. Smooth (bicubic) reading
   of the solver, plus finer moving detail whose height follows local speed and turbulence: flat in
   the calm, choppy and torn in the flood. Detail is carried *with the flow* (two blended phases), never
   sliding across it.
3. **The front.** Shallow water cannot curl over. So find the front (steep, fast, shallow
   ahead) and there push the surface forward and up into a rolling, lumpy wall with strong 3D noise,
   thick white-brown foam in clumps, a dark face, and spray thrown forward. In the bay it is a steep
   face with a plunging lip and light through the thin crest; on land it is a boiling metre-high front
   full of rubbish. Study it from the side and from ahead at 10 m.
4. **Colour.** Calm sea: clear green-blue, sand seen through the shallows with absorption by depth,
   refraction. The flood: opaque grey-brown, darker where deep, never blue. Reflections of sky and
   buildings (screen space plus sky), roughness that rises with turbulence and foam, sun glitter.
5. **Foam** as real structure: lace, streaks along the flow, scum lines behind buildings, bubbles up
   close; from a texture of layered noise with height and shadow, not white paint.
6. **Spray and mist** on the card: about 100,000 particles from the front and from walls hit hard
   (sheets thrown up building corners), as stretched droplets close up and lit soft puffs further off,
   fading softly where they meet things, drifting with the wind.

### The city

About five short blocks at the front in full detail: a promenade with railing and palms, a shore road,
three streets inland, two cross streets, 24 to 30 buildings. Simpler ones behind, the same kit.

- Buildings from parts with real depth: concrete frame, recessed windows with frames, sills and glass
  that reflects, dark rooms with a hint of curtains and things inside (interior mapping), balconies with
  railings and washing, air conditioners, pipes, cables, shop fronts with shutters, awnings and invented
  names, parapets, water tanks, dishes, stairs. Stains, repairs and slightly different plaster on each.
  Three families: 4-8 floor concrete blocks (stand), 2-3 floor brick and concrete houses (lose their
  ground floor), 1-2 floor timber houses, kiosks and beach bars with tile or sheet roofs (give way).
- Streets: worn asphalt with markings, cracks, patches and manholes, kerbs, paved footpaths, lamp posts,
  poles with sagging wires, signs, bins, benches, planters, scooters, parked cars, parasols, sunbeds,
  rowing boats and one or two fishing boats.
- Cars: at least four different own bodies (hatchback, saloon, van, pickup), no real brands, built from
  smooth cross-sections with rounded edges, wheel arches, separate glass, lamps, mirrors, wheels with
  rims, a dark interior, plates; varied paint, dirt. They are seen from 2 m, so no boxes on wheels.
- Palms with bent trunks and drooping split leaves; trees and hedges; all bend in wind and in flow.
- **Scale cues** are what sells it: doors 2.1 m, floors 3 m, kerbs 0.15 m, railings 1.1 m.
- Textures: CC0 sets from Poly Haven (asphalt, plaster, concrete, brick, roof tiles, corrugated iron,
  planks, beach sand, damp sand, mud, pavement), 1k or 2k jpg, colour plus normal plus roughness/AO, broken
  up with large scale variation so nothing repeats visibly. Sky: a CC0 `..._puresky` picture with sun and
  clouds (for example `kloofendal_48d_partly_cloudy_puresky`), used for background and ambient light, with
  the sun light in the exact direction and colour of its sun. Files come from
  `https://api.polyhaven.com/files/<name>`; send a plain browser user agent, never the owner's name,
  e-mail or project.

### Wet and dirty

Every ground, wall, car and prop material reads the "highest water" and "last wet" fields at its world
position: below the line it is darker, smoother and mud-coloured, with an uneven tide mark and drips;
streets keep a film, then puddles and silt; sand stays dark and mirrors the sky after the sea draws back.

### Damage

- Rapier for up to about 600 bodies: all cars, boats, sunbeds, bins, kiosk parts, crates, planks, roof
  pieces, trunks, broken walls. Fixed colliders for buildings and ground. Buoyancy, drag and lift from the
  2 m copy at 4 to 8 points per body, so cars lift, turn, bob, knock together, wedge in side streets and
  pile up against buildings; most fill slowly and sit low, nose down. Bodies at rest sleep.
- 20,000 to 40,000 small things (splinters, leaves, bottles, foam board, reeds) on the card, carried by the
  flow, thickest just behind the front and in eddies, stranded when it drains.
- What breaks is decided from depth times speed squared at the walls of each building: glass and shop
  fronts first (pieces fly inward with the flow, water and rubbish show in the rooms), then ground floor
  infill, railings, poles that lean and drop their wires, then whole weak houses: walls fold, the roof
  drops, breaks and floats off in parts. Strong ones keep their frame with a torn, stained ground floor.
  Nothing may vanish or pop: every broken part becomes a body, small pieces or rubble.

### The picture

WebGPU, HDR, `RenderPipeline`: shadows in cascades that reach from door handles to the bay, ambient
occlusion, screen space reflections where affordable, TRAA with right velocities for everything that
moves (water and instances too, or it smears), light bloom, sea haze by distance, AgX or similar with
gentle grading and grain. Camera near 0.1 m, far several km, no z-fighting. If the camera dips below the
surface it is in brown murk. Pixels capped near 2560x1440; the scale steps down by itself if frames stay
over 18 ms and never flickers between steps.

### Controls

Drag (or click to lock) to look, WASD, Q/E down and up, Shift faster, wheel sets speed, smooth start and
stop. Space pause and continue, R restart, H hides the bar, 1 beach front, 2 street level, 3 above the
city, 4 behind the promenade wall at car height, 5 rooftop towards the sea. A slim bar with buttons for the same and the name of the
phase. Plain English, no em dashes. It starts by itself at viewpoint 1.

`window.__tsunami` for the scripts: `ready`, `time`, `pause()`, `play()`, `restart()`, `runTo(seconds)`
(steps as fast as the card allows), `view(name | {from, to, fov})`, `stats()`.

## Chunks

Each leaves a page that runs, tests that pass, and commits on `main` (`feat:`, `fix:`, `docs:`, `test:`,
no attribution lines, never push). Commit often.

1. **The sea, the ground and the light.** Project, clock, camera, bar, ground, solver with its tests,
   dressing fields, the water's look including the front and first spray, beach, sky, sun, shadows, passes, the
   street layout as plain but correctly sized buildings standing in the water, `look.mjs`, `check.mjs`.
   Most effort goes in "How the water looks".
2. **The city and the cars.** Detailed buildings, streets, props, plants, cars, wet materials, far town
   and headlands. Everything looks right standing still, before and after the flood.
3. **Damage and the last look.** Bodies, buoyancy, breaking, small rubbish, splashes at walls, mud and
   wrecks after the drain, then rounds of stills against the list below, then speed.

Lead check after chunk 1
Lead check after chunk 2

## Verification

Everything headless, `chromium.launch({ channel: 'chrome', headless: true })` with the flags
named in the hand-off (real NVIDIA card, refuse to report if it is not).
Another project shares the card: one browser at a time, runs under about two minutes, closed after.
Stills go to the session's scratch folder, never into the repo. Never open a window. Port 5200 only.

- `npm test`: ground, layout (no overlapping buildings, streets wide enough), clock, sea level script,
  breaking rules. Pure code, no browser.
- `npm run check`: on the card. Still lake over bumpy ground moves under 1 mm/s; a dam break matches the exact
  solution within 5 % in level and front place; no depth below 0 and no NaN over the whole event;
  water stays within 1 % of what came through the edges; flood depth on the shore road 4-8 m; pause for
  3 s changes no buffer while the camera moves; after restart the state equals the first start; no console errors.
- `npm run check -- --speed`: 1920x1080, whole event from viewpoints 1, 2 and 3 with nothing else on the card
  (`nvidia-smi` first). Pass: average at least 60 a second and 99 % of frames under 22 ms.
- `npm run look -- <folder>`: stills at fixed times and places: calm beach, drained bay, the wave from
  the beach at 10 m, the front in a street, street level in the flood, cars piled up, a wall splash, above the
  city at the peak, a house giving way, the street after the drain, plus a strip of six frames 0.1 s apart.

**Realism list**, checked by looking at every still at full size and at crops, with each "no" fixed or
written down honestly:

1. Is the flood brown, opaque and full of things, with foam in streaks and lace, as in footage from
   Japan 2011 and the Indian Ocean 2004?
2. Does the front look like a tumbling wall with its own shape, not a ramp of a sheet?
3. Does water pile up on the sea side of buildings, speed up between them and leave wakes?
4. Is the line where water meets walls, ground and cars clean, with foam and a wet margin?
5. Is there any surface over 2 m wide with no detail at 3 m distance? Any visible repeat?
6. Do cars, doors, kerbs and floors have the right size beside each other?
7. Do floating things sit in the water (partly sunk, tilted, wet), and pile up where flow would push them?
8. Do sun direction, shadows, reflections and sky agree? Is there contact shadow under everything?
9. After the drain: tide marks, mud, puddles, wrecks?
10. Would a stranger take a still at half size for a photo or a good film shot? If not, what gives it away?

## Risks

- **It looks like a game from 2005.** Chunk 1 spends its time on water and light before any city detail.
- **Mesh water edges and TRAA smearing** are the two classic tells: check them in motion with the strip.
- **Shader and buffer limits**: ask the adapter for 10 storage buffers per stage or pack fields in vec4s.
- **Speed**: solver, shadows and reflections compete. Give up reflections' resolution first, then
  far shadows, then particles; solver grid last.
- **Late readback**: bodies use water a few steps old; clamp forces so nothing is flung.
- **Loading** over 15 s: build geometry in groups, show one line of progress.
- The repo is public: no private paths, names or e-mails in any file that is committed.

## Outcome

### Chunk 1 (built)

Built: project, clock, camera, bar, ground, layout, solver (1800 x 1200 cells, two sub-steps of 1/120 s), dressing
fields, water surface with moving detail, breaking lip, foam, refraction and screen space reflections, 100,000 spray
particles, sky, sun with three shadow cascades, ambient occlusion, TRAA, bloom, murk under water, `npm test`,
`npm run check`, `npm run look`.

Measured on an RTX 5070 Ti at 1920x1080:

- Still lake 0.02 mm/s. Dam break 0.22 % off in level, 0.66 % in front place, along x and z.
- Whole event: lowest depth 0, no NaN, water balance 0.00 %. Shore road 5.26 m deep at its highest, at 62 s (mean along
  240 m of road, read every second).
- Drawn water is at most 1.12 m above the solver's level in the same cell, and at most 0.76 m above the water around it
  beside walls. Both are read every 5 s of the event and are part of `npm run check` (1.2 m allowed for each).
- Pause and restart leave solver state, edge sums, processor copy, dressing textures and spray equal bit for bit.
- Speed, card at 0 % before the run: 231 (beach), 248 (street) and 223 (above) pictures a second, 99 % under 10.7 ms.
  These are times between pictures without a frame limit, so only about one picture in four holds a solver step. At 60 a
  second each one does: judge by the 99 % value, not by the average.

Different from the plan, and why:

- The sea bares about 70 m, not 150 m. On a bed that falls 9 m in 350 m gravity alone needs 35 s to pull water back
  150 m, longer than the time given. The bed is steeper near the beach than a straight line for the same reason.
- The front reaches the shore road at about 55 s, not 52 s.
- A change at the sea edge takes over a minute to reach the beach. The first 86 s before event time 0 are therefore solved
  on one line of cells on the processor, and only the last 14 s with the full solver.
- The incoming wave is 6.7 m, because the houses throw water back: 7.6 m gave 7.45 m on the road, 9.2 m gave 11.7 m. It
  is up to 14 % higher or lower along the shore, so that the crest is not one straight edge.
- On land the drawn level is lowered where water stands up against a wall or in a heap, and a thin film on a roof is not
  drawn. This changes the picture only, not the solver.
- All water that has crossed the beach is drawn muddy, whatever the mud field says, because thin edges stayed blue.

What still gives the picture away:

- Behind the front, where the shore road meets a street, the solver holds a heap of water, by eye 2 to 3 m high. It is lower
  than before but still reads as a hill in `front-street`. It comes from the closed row of houses, not from the drawing.
- Foam on the bay wave is smooth and very white on its tops at a distance.
- Pools on the bared bed are a strong blue-green, because they mirror the clear sky.
- A thin dark blue line, the sky in a film of water, runs in front of the flood on dry asphalt.
- The street after the drain (168 s) is still under water, so the silt and puddles there are not seen in any still.
- Nothing floats in the flood, buildings are plain and the promenade is bare: chunks 2 and 3.

### Chunk 2 (built)

Built: detailed buildings, shops with rooms, roofs, signs, street furniture, wires, palms, trees, 57 parked cars of four own
bodies, fishing and rowing boats, worn asphalt, headlands and far houses, one shared function for wet, mud and tide marks.
`npm test` also covers the pieces, the parked cars and the props; `npm run check -- --fall` runs only the falling building.

Measured on an RTX 5070 Ti at 1920x1080, card at 0 % before the run:

- 211 (beach), 175 (street) and 159 (above) pictures a second. 99 % under 12.0, 13.9 and 13.7 ms. The aim was 13 ms: street
  and above miss it by about 1 ms.
- Ready after 8.7 to 10.1 s. Textures 38 MB. Shore road 5.27 m deep at its highest. All checks of chunk 1 still pass.
- A house dropped to rubble during the flood: all 900 cells under water after 6 s, 2.15 m deep, balance 0.00 %, and the
  restart equals the first start bit for bit.

Interfaces for chunk 3:

- `sim.dropBuilding(id, height = own ground + RUBBLE, seconds = 1)`: lowers the ground of a building's cells in event time, then
  clears its cells in the `solid` texture. `sim.fallen(id)` gives 0 to 1, `sim.over(id)` reads the water on the rubble. Restart
  undoes it. The rubble is flat in the solver, and it has no visible geometry yet. (`src/water/fall.js`)
- `city.pieces`: `list`, `of(building, kind)`, `place(id, at, turn, state)`, `where(id)`, `setState(id, GONE | BROKEN | WHOLE)`,
  `tint(id, color)`, `restart()`. Each entry has `size`, `mass`, `building` and `at` in the middle of the piece.
- Kinds of a building: `frame`, `infill`, `glass`, `door`, `shopfront`, `shutter`, `railing`, `cooler`, `sign`, `awning`, `cloth`, `roof`, `tank`,
  `dish`, `rooms`, `furniture`. A flat roof belongs to `frame`. Upper walls belong to `frame` too, also in timber houses.
- Kinds of the street: `car`, `lamp`, `pole`, `wire`, `bin`, `bench`, `planter`, `bollard`, `fence`, `parasol`, `sunbed`, `scooter`, `rowboat`,
  `fishingBoat`, `road sign`, `sea wall`, `tree`, `palm`, `bush`, `plant`, `grass`. `BROKEN` changes only glass so far.
- `sim.waterAt(x, z)`: level, depth and speed from the 2 m copy. `sim.ground` follows fallen buildings.

What still gives the picture away:

- Everything stands still in the flood: cars and bins sit under water where they were parked.
- 205 s into the event the street is still under water, so mud and silt on the ground are not seen in any still.
- Tide marks are one even dark band with a wavy edge.
- Walls between windows are plain at 3 m, and the pastel plaster is clean and even for an old town.
- Trees have few clumps and one shape of leaf. The scrub on the headlands is still made of separate dark blobs.
- The sealed edge of a road patch can look like a painted mark. Close up, the vans have a lumpy bonnet.
- Offshore sand bars show through the calm sea as brown bands from above.

### Chunk 3 (built)

Built: up to 600 rigid bodies that float on the simulated water, breaking by depth times speed squared, 12 collapsing houses
and others that lose their ground floor, water through torn-out ground floors in the solver, about 60,000 loose pieces, mud,
silt and tide marks, a second surge at 70 to 80 s, a steeper town with ramps to the beach so that the flood drains by itself.
No water is taken away anywhere: an early version let it seep into the ground, and that was removed.

Measured on an RTX 5070 Ti at 1920x1080. The scene is the one of d154d0e; 94dfcb6 changes only a check script:

- All of `npm test` (20), `--solver`, `--fall`, `--pause`, `--event`, `--start` pass. Shore road 5.04 m at 74 s, balance 0.00 %,
  fastest body 13.0 m/s, nothing hangs at 33 moments. Ready after 9.5 to 14.3 s.
- `--speed`, `HELD` still 50,000: beach 167.7 pictures a second, 99 % under 20.0 ms; street 153.1 and 19.7 ms; above 137.6 and
  20.5 ms. Picture scale 1 each time.
- What these numbers hide: without a frame limit the card is so far behind that the clock waits for the late readback, and the
  event took 736, 932 and 1128 s. So few pictures hold a step. Those that do took 14.0 to 14.9 ms on average and 99 % stayed
  under 27.0 to 29.4 ms, which is over 22.
- A normal viewer does not meet this: with the frame limit of the screen (about 130 a second) 210 s took 210.2 s at the street
  view, and 7 of about 23,900 pictures came later than 25 ms.
- New `--pace` check, thinned to 60 a second: 210.2 s at street, 210.1 s at beach and above. It fails above 220.5 s.

Learned in this part:

- The white drops beside calm walls were in the stills only. Spray starts from fields that are renewed when a picture is drawn,
  and `look.mjs` drew none while it ran ahead, so drops flew from where water had hit at the still before. It now draws for
  3.3 s before each still. Spray at walls also needs depth times speed squared above 8 m3/s2 now.
- The thin brown sheet on the lower streets stays. At 205 s 138 m3/s still run through x = 82, 16 to 40 cm deep at about
  3.5 m/s, fed by 5,000 m3 between the houses behind it. One try: the sea front 25 cm higher between two street ends. It
  halved the water there (20 to 10 cm) and no still looked different, so it is reverted. A second try was not made, because
  no small change of the ground can empty those 5,000 m3 in time.
- The car in front in `front-street` floats: water 0.61 m deep, the car lifted 0.25 m, 0.35 m over the foot of its wheels.
- Roofs that came down have mud at the eaves, missing and loose tiles. Torn-out trees keep single muddy twigs. Silt in the
  shade is paler.
- In the full set of stills a rowing boat stood on its bow in the calm sea and on the bared bed (`calm-edge`, `drained-bed`).
  It started tilted so far that its side was in the sea bed, which held it there; it now starts nearly level (`street.js`). The
  `shop` camera stood inside a parked car and has moved.
  No check: a start in the ground shows in the first still of the calm sea.

Realism list, from the 67 stills of be7046c, most of them seen at half size and the best five at full size:

1. Yes for colour and foam. Rubbish is thinner than in real footage, and far out it is a sprinkle of single pieces.
2. Partly. In the bay it is a real breaking wall. In the street it is a rough, foaming slope, not a tumbling wall.
3. Yes: it heaps up on the sea side, runs faster between houses and leaves foam in the lee.
4. Mostly. Clean lines and wet margins; on thin water beside pillars there is a soft pale seam.
5. Large walls are plain at 3 m. The drained flood is smooth over tens of metres. No repeat was seen.
6. Yes.
7. Mostly. Cars tilt and sink, but rubbish lies evenly and piles up in few places.
8. Yes. Shade is dark beside the bright sun.
9. Tide marks, mud and wrecks yes. Puddles and silt show only in the upper town, the lower town is under a brown sheet.
10. The bay with the boat, the street flood and the upper town after the drain could pass. The front in a street and the views
    from above do not: clean cars, plain walls and a front without height give them away.

Lead check and review:

- On be7046c every part of `npm run check` but `--speed` ran again and passed, with one exception: `--start` in a window of
  2560 x 1440 fell to picture scale 0.72 at 56 a second while other work ran on the PC. The numbers of `--speed` stay those
  of d154d0e, because after it only a boat and the gaps in the roof tiles changed.
- One fresh review of the whole range. Fixed from it: a screen of 50 Hz or less made the picture soft for good; a lost graphics
  card now says so; under the sea outside the simulated area there is brown murk too; a drag ends when the window loses focus;
  keys 1 to 5 work with Shift; `--event` judges how fast bodies are and how deep they sink before `bodies.js` corrects them,
  where it used to judge the corrected numbers; `--start` also fails when a large window runs slower than real time.
- Looked at and left: the page also runs with only the limits that WebGPU guarantees, so no card needs to be turned away.
  40 pieces of the sea wall start 0.86 m in the ground and are lifted once under water, and one wedged car is lifted again
  and again under 3.8 m of brown water.
- Open for the owner: from about 63 to 94 s the flood stands over the camera of the first view, so a viewer who touches nothing
  sees plain brown. It could move up to the view above the town by itself.

### After the owner's first look (built)

The owner asked for three things: the wall of the incoming wave flickers, parked cars stand wrong, and the wave should be bigger.

1. Cars: done. All loose things that are there from the start had their own turn stored a second time in the body's axes, so a
   car at 90 degrees was drawn at 180 as soon as its body woke. `heldBy` in `parts.js` is now the one way to put pieces on a body.
   Streets drive on the right like the other roads. `npm test` checks the turn, the kerb and the direction. Seen in three streets,
   on the shore road and on the cross road; 51 of 57 cars are still carried off by 56 s. `--event` and `--pause` pass.
2. Flicker: done. `npm run check -- --flicker` guards it, in about 30 s, and is part of the plain `npm run check`.
   - Number used: the wall is unrolled along its own motion (front found per metre of shore, foot and crest projected to the
     screen), then the share of its points whose brightness goes up and down again by more than 14 of 255 in three pictures.
     On the bigger wave, spray hidden, 24 pictures: above 5.80 %, beach 3.67 %, street 9.42 %. With the fix 0.98, 0.35 and 2.49 %; the check allows 2.0, 1.2 and 4.5 %.
     With two pictures per solver step, as on a screen of 120 Hz, every second picture gives 5.9 to 6.9, 3.7 to 5.1 and 9.2 to 11.1 %
     before and 0.8 to 1.0, 0.3 to 0.4 and 2.1 to 2.4 % after.
     At fixed pixels the number misleads, because fine foam that really moves flips them too.
   - Cause 1: foam and lumps are fixed to the water, but the wave runs through it at about 22 m/s, and one metre of ground is the
     whole height of the wall, so the pattern on the wall is a new one in every picture. Fix: on the wall of the bay wave read them
     at (z, height of the water, rising 2 m/s) in both shaders. `climb` alone is not the cause: without it nothing changes.
   - Cause 2: the sharp front crosses a solver cell in 1.4 steps, so its height and light pulse. Fix: soften the drawn level along
     x and z near the front (Gauss, 2.2 cells) after the widening in `drawn.js`, and take normals there over 0.9 m.
   - Cause 3: cells of 1 m and more in far patches. Fix: `SPLIT` 4 for 2, paid for by `forceSinglePass`, which gave the
     same picture in one pass instead of two.
   - Cause 4: the smoothing got the speed of the water. Fix: the speed of the wave, from the change of flow over the change of
     depth across the front.
   - The softened level is up to 4.5 m over the solver in single cells at the foot of the front, but never over the crest beside it.
     So `--event` compares it in the bay with the highest water within the softening, 5 cells or 2.5 m to each side, and on land
     with the single cell as before. The limit is still 1.2 m, now also read every second from 34 to 50 s: at most 0.88 m.
   - From x = 4 to 32 m all this fades out, so on the beach, from about 44.5 s on, the front is drawn as before: a foaming slope.
3. Bigger wave: done, all of `--event`, `--solver`, `--pause` and `npm test` pass. A tree that `--event` once called hanging did not: it
   drifted at 13 m/s, two thirds in the water, across a step in the flood. The check looked only at the 8 corners of its 5 m long body, and
   both ends were in the air. It now looks along the whole body, limit unchanged. With the smaller wave this tree still stood at that moment.
   - Height of the front, mean over 200 m of shore, old and new: x = -100: 5.2 and 8.0 m; -60: 3.4 and 5.9 m; -30: 1.8 and 3.9 m; 0: 1.5
     and 3.3 m. Crest over mean sea level: 1.7 and 4.5; 1.0 and 3.4; 0.9 and 3.0; 1.8 and 3.6 m. At x = -100 at 39.8 and 39.7 s.
   - Shore road 5.04 and 7.15 m, inside the 4 to 8 m that `--event` wants, so that range stays. 0.12 and 0.20 m left at 210 s.
   - Under water, old and new: beach view 34.5 and 41.5 s, street view 0 and 9 s (57 to 66 s), sea wall 59.5 and 61.3 s, others 0.
   - Speed of the water stays at the limit of 24 m/s. Two sub-steps would give a CFL number of 0.61 (0.53 before), so from 26 to 56 s the solver
     takes three, which gives 0.41.
   - The water reaches the promenade at 45.7 s for 48.3 s and x = 134 at 49.5 s for 55.1 s. The stills of the front, of the houses and
     of the floating cars in `spots.mjs` are taken earlier; `cars-float` looks from further inland, because the cars go faster.
   - In the streets the lip of the front is drawn over ground that is still dry: a camera at eye height sees it pass overhead as a thin
     sheet for about 0.3 s (x = 127 at 49.1 to 49.3 s). The front in the streets is the next job.
4. Owed: `--start` passes but for its large window of 2560 x 1440. Other work kept the processor at 40 to 97 %, and there the picture
   scale fell to 0.85 or 0.72 in some runs and stayed 1 in others, on 556bbeb just as with the new drawing (45 to 72 and 76 pictures a
   second). Run it again on a quiet PC, with `--speed` and `--pace`.

### The owner's second round (built)

The owner's words: "move up would be better, tumbling wall sounds good as well."

5. Camera that moves up. When the flood is about to cover a ready viewpoint (keys 1 to 5, the buttons, the start) and the viewer
   has not taken the camera, it rises smoothly to the view `above`, before the screen turns brown.
   - "Taken" means a drag, a locked mouse that turned, or a flight key since the viewpoint was chosen. Then it never moves by itself.
     Taking it in the middle of the rise hands it over at once, without a jump.
   - It has to know before the water is there: look at the 2 m copy of the water around the viewpoint and on its sea side, not only
     under the camera. No table of times per view, because the next change of the wave would break it.
   - Straight up first, then over to `above`, through no house. About 3 to 4 s, soft at both ends.
   - A viewpoint chosen while it is under water starts above the water there and rises from there, so the key does something and
     nothing is brown. Pause stops no rise that has begun. Restart goes back to the viewpoint that the viewer chose.
   - Viewpoints given by scripts as `{ from, to, fov }` never move by themselves.
6. The front in the streets becomes a tumbling wall: steep, foaming, brown, pushing dirt, planks and rubbish ahead of it. It still
   follows the water model and the houses, and it must not flicker.
   - First in the solver: a front full of rubbish is held back at its foot, so it stands steeper than clean water. More friction
     where a cell became wet a moment ago is honest and makes the front blunt.
   - Then the drawing: what works in the bay (pattern laid on the wall, softened level, normals over a wider step, speed of the
     front) ends at x = 32 m and has to go on in the streets, where the front runs in any direction and not only along x. Laying
     the pattern along a turning direction jumps, so blend the two axes by the direction squared.
   - No lip over dry ground: the foot of the wall touches the street.
   - Rubbish travels in and just before the wall, spread over the width of the street, not as one box-shaped heap as now at the
     promenade.
   - Measured: height of the drawn water within 2 m behind its leading edge, in three streets, before and after; the share of
     points that flicker, with a street camera of its own in `--flicker`.
   - Built in two parts: 6a the water (`drawn.js`, `shape.js`, `surface.js`, `spray.js`, the street camera of `--flicker`), 6b the
     rubbish (`rubbish.js`), together with 7 and 8.
7. Trees that bend over slowly. The owner: "trees does not have proper physics. They just get bended right away once the heat wave
   hits, instead of like slowly bending over."
   - Cause, from the code: the leaf material in `plants.js` moves every point by the speed of the water at the root in this very step
     (`push`), so a tree has no weight and no memory and is bent fully in the picture in which the front arrives.
   - Each palm and tree (yard trees too) gets a bend with a speed of its own, kept over time: pushed by depth times speed squared on the
     part of trunk and crown that is under water, held by a stiffness and a damping from its height and thickness. The trunk gives way
     slowly from the root, the crown lags behind it and swings after. When the push ends it comes back slowly and not fully.
   - A tree that is torn out goes over from the bend it has, without a jump. Pause, restart and two equal runs stay as they are.
   - Measured: the angle over time around the hit for a palm, a street tree and a yard tree; no step between two pictures above a
     limit that the builder names, in `npm test` for the pure part and in a check on the page.
8. Flaws in the owner's own pictures, each looked at, its cause found and fixed at the source:
   - At 46 s from above, white foam lies in patches with nearly straight edges around the huts on the promenade.
   - At 49 s from above, a straight line runs across the whole flood parallel to the shore, just on the sea side of the palms (sea wall).
   - At 79 s the wet mark on a pale house has a stair-stepped upper edge, in steps of a solver cell.
   - At the front some rubbish seems to hang in the air beside a lamp post (with 6b).
   - Seen by the lead in the frames of the palms, 46.5 to 48.7 s: where the water hits a hut on the promenade, the spray stands for two
     seconds as a box with straight upright sides and looks like a fire of straw. Wanted: a burst that opens like a fan, uneven, thrown
     inland by the current, that falls back and leaves mist.
   - Left from point 7: the crown of a palm in fast water stays a full round rosette. Its leaves have to stream out with the current.
9. The front seen from the side and close by, in the sun, has to read as water. Now it looks like fur, straw or a heap of dry earth
   (`front-side`, and the owner's angle 3). From ahead and from above it is right and has to stay so.
   - Seen in the stills: fine hairs of light and dark run down the whole wall with the same strength everywhere, there is no calm wet
     area for the eye to rest on, and nothing mirrors the sky.
   - Wanted: large and small beside each other. Smooth, wet, brown water with a clear shine in areas of half a metre to two metres, foam
     in round clumps and torn patches at the crest and the foot, wide streaks along the current on top. Contrast at the scale of
     centimetres only inside foam, and weak.
   - The same for the wide flood behind the front, over beach and promenade from 46 to 50 s: it is one even light tan with small dark
     dents everywhere and looks like a field of dry sand. Wanted: dark grey-brown water with long swells and a wet shine, and foam in
     streaks, bands and torn nets with open water between them, more of it near things in the way and less further back.
   - Causes read from the code by the lead, to be proved first by switching each off:
     - Bare muddy water is drawn matt (`surface.js`): `silty` halves the fresnel part and adds 0.24 to a roughness that is already 0.3.
       But mud changes only what comes from below the surface. The surface stays wet and mirrors the sky strongly at a flat look. The
       glitter that `silty` was made against comes from bumps that are too fine: take those away and keep the mirror.
     - The bumps come from the ridged pattern `chop`, which reads as clods of earth on a matt surface. Bare water needs rounder and longer
       forms, drawn out along or across the current, and the sharp ridges only where water breaks.
     - Foam is nearly everywhere: `torn` has a floor of 0.62 on the wall, and behind the front `fields.x` starts at 1 and lives 6.5 s
       (`dress.js`). A wall with 25 to 45 % foam and a flood with 10 to 30 % leave water to be seen.
     - The body of the flood is lit by the whole sky at 1.2 times its colour, so it is as light as dry sand. In footage it is dark.
   - The water piled up at house fronts is a smooth brown cliff close by: the same cure.
   - Judged on stills from the side, from ahead, from above and at angle 3 (from [78, 4.9, 40] to [76, 4.6, 80], fov 58, at 46.9 s), each
     at full size and as a crop, and on six frames in a row. `--flicker` stays under its limits.

10. What the lead still sees in the stills after point 9, in this order:
   - A black hole in the water: `street-flood` at 74 s, a long black wedge beside the fallen house, with a ragged edge of single pixels.
   - Rubbish in the air (left from point 8): angle 3 at 46.9 s, boards and beams stand or float up to a metre over the crest behind the
     green bin. First find out whether they are rubbish or bodies. With a cheap check, because `--event` looks only from 50 s on.
   - The sandy strip: brown water before x = 4 m keeps the old light, matt look, on the beach at 44 to 46 s and behind the flood from
     above at 47 s. How it is drawn has to follow the mud in the water and not the place. The clear green sea and the wave of the bay stay.
   - Foam on the water piled up at house fronts is a net of thin hard lines, like veins. Wanted: torn, softer, of uneven width.

Order: 7, then 8, then 9, then 10, each with its own commits and its state written below.

State of the second round:

- Point 5: done. The deciding part is `src/camera/rise.js` (pure, `tests/camera.test.js`), `--camera` checks it on the page.
  - The camera watches the edge of the water that is as high as itself, in four directions up to 28 m, and leaves when that edge
    will be there within 1.2 s. By the speed of the edge and not of the water, because at x = 92 m water heaps up over the street
    camera's height and stays there: judged by its speed, the camera left before the front came through the street.
  - Untouched: beach leaves at 45.2 s (under water from 46.9 s), sea wall at 46.2 s (46.9 s), street at 50.5 s (57.5 s), after the
    front has passed below it. Above and rooftop stay. These times are from before the friction of point 6.
  - `--speed` and `--pace` give the viewpoints by their place, so their camera stays in the flood and old numbers compare.
- Roofs: flat roofs of 11 buildings hung on a piece of ground floor furniture and vanished with it; posters hung on the shop
  sign. Both fixed, two tests in `scene.test.js` name the building and the cause.
- Point 6, the solver: done. Cells from x = 42 to 62 m on that became wet less than 0.4 s ago get up to 0.09 more friction
  (`HELD` in `sim.js`, `held` in `solver.js`; the proof page does not use it).
  - Drawn water within 2 m behind the leading edge, x = 88 to 130 m, before and after: street z = 0: 1.10 and 3.49 m; z = 60: 1.37
    and 3.68 m; z = -60: 1.27 and 3.76 m (`t.drawn.frontIn`, mean over about 300 readings each).
  - The front at z = 0 reaches x = 78, 100, 130 and 180 m at 47.1, 48.4, 50.1 and 53.5 s, before at 46.8, 47.8, 49.1 and 51.6 s.
  - Shore road at its highest 7.23 m at 65 s (7.15 m before), 0.19 m left at 210 s (0.20 m). 12 houses fall, 8 lose their ground
    floor. Drawn water at most 0.89 m over the solver.
- Point 6a, the drawing of the front: built.
  - `soften` in `drawn.js` runs on land too. Seen from open water nothing behind a wall counts, a dry cell in a wall takes the water of
    its open side, and water that stands on a house keeps its own level: mixed with the street, one of the two stood up to 3.7 m too high.
  - `findJump` fades the crest only where the front runs at a wall. Beside a wall it goes on, so the front reaches both rows of houses.
  - The softening gives the wall a known slope, so `surface` in `shape.js` knows from the height of a point how far it lies behind the
    foot, and pushes it that far forward (`SLOPE`, `AHEAD`). The wall stands upright and nothing hangs over dry ground.
  - Round heaps fall down the wall at 2.6 m/s (`FALL`, `heapsOf`). The foam of the crest hangs as low as they have fallen (`rollerOf`),
    bulges over the dark face and shades it. The same heaps decide shape, foam and shade, so they move as one.
  - Drops from the front on land leave with the speed of the water. Before, at 7 m/s from a front of 18 m/s, it swallowed all of them.
  - Tried and dropped: hard fine bumps and unblurred heaps, both looked like rock.
  - Height within 2 m behind the edge: 3.43 m in street z = 0, 3.76 m at z = 60, 3.83 m at z = -60 (3.49, 3.68, 3.76 m before).
  - `--flicker` has a camera `town` ahead of the front in street z = 0, without spray and rubbish: 5.3 % before, 2.8 to 2.9 % now, 4.5 %
    allowed. The three cameras on the bay give the same numbers as before.
  - `--event` compares the drawn level everywhere with the highest water within the softening.
- Point 6a, open:
  - A camera at eye height sees the hollow inside of the wall for 0.2 s (0.15 to 0.23 s before): the wall is over it before the 2 m copy
    of the water, which decides about the brown picture in `main.js`, says so.
  - Close up in the sun the crest still looks a little like wet mud, and at 2 m one sees the edges where heaps fold over each other.
  - Frame times could not be judged: other work kept the processor at 82 to 89 %. Time on the card with a solver step, medians of two
    runs each, before and now: front 14.1 and 14.5, 14.0 and 16.1 ms; street 14.2 and 16.1, 15.3 and 17.0 ms; flood 14.9 and 16.0,
    14.8 and 15.5 ms. Measure again on a quiet PC against 14 ms.
- Point 6b, the rubbish: built (`rubbish.js`).
  - Each piece has a place of its own 0 to 14 m behind the edge (`LOAD`), most of them near the front. It looks up to 18 m ahead along the
    current for the dry edge and runs a little slower or faster than the water until it is there. Before, all ran up to 1.3 times as fast.
  - In the wall it rolls under and comes up again, pushed in against the normal of the drawn surface, so its middle is never over the
    water. The old heap lay up to 0.75 m over it: that was the rubbish that hung in the air beside the lamp post.
  - Pieces of the first places are drawn up to 2.6 m further ahead (`FOOT`), because the drawn foot runs ahead of the water of the solver.
  - Wet and dark, fewer broken pieces of furniture, some of it starts on the beach and the promenade, less in the middle street.
- Cars in the front: fixed (`float.js`, `bodies.js`).
  - Cause: the current pushed 0.42 m above the centre of mass, as high as the air in the car lifts it, and rolled it over. Now it pushes
    on the middle of the whole side (`sideOf`). Water faster than the limit of 13 m/s kept pulling at bodies held at that limit.
  - Water thrown up at a house front, up to 15 m over the street, bore cars up to the roofs. Water that stands higher than on both sides
    within 15 m lifts heavy things no more, from 5 m over the ground on (`HEAP`).
  - From 46 to 60 s, before and after, 57 cars: over 60 degrees 16.3 and 4.5 % of the readings, cars that were ever so 44 and 12,
    underside over the water at most 10.3 and 6.2 m (on a low roof; 1 of 100 readings over 6.2 and over 3.2 m). All 57 are carried off
    in both. The slope of the water, the 2 m copy and the damping hardly mattered. `--event` allows 8 %.
- Point 6b, the look of the wall: built (`shape.js`, `surface.js`, `spray.js`).
  - Shape: the wall leans back towards a round top (`back`), its foot runs out thin, the heaps are wider and softer (`heapsOf`,
    `rollerOf`), the crest goes up and down along the front. Height within 2 m behind the edge: 2.71, 2.79 and 2.88 m in the streets
    z = 0, 60 and -60 (3.43, 3.76, 3.83 before), lowest tenth 2.11, 2.25 and 2.45 m.
  - Light: tan foam over most of the wall, pulled out along its fall (`PULLED`), lighter brown water in the gaps (`AIRY`), and the sky
    mirrored in both. Before, the shine was turned down on the front, and it was the main reason why it looked like rock.
  - Drops: torn sheets and drops at the crest, drops at the foot, mist that keeps up with the front.
  - Tried and dropped: foam over nearly all of it looks like a sand slide, large sheets like feathers, bubbles in the gaps like soil.
  - `--flicker` in the street: 3.8 % (2.9 % before, 4.5 % allowed). The three cameras on the bay are unchanged.
- The hollow inside of the wall: fixed. `cover.js` draws the water around the camera as triangles on the card and looks whether one is
  over it, in the same picture, and `pipeline.js` reads the answer. `--event` checks it with an eye in the street z = 0.
- The flung parasol: fixed. It hung on a palm, and a boat of 3.6 t pressed it against the trunk until it shot out at 31.7 m/s. Before the
  change of the cars this did not happen (17.9 m/s at most until 53 s). Things up to 10 kg now give way to cars and
  boats (`FRAIL` in `bodies.js`), a test in `damage.test.js` has the boat and the palm. The fastest is now a piece of the sea wall, 27.0 m/s.
- "Nothing hangs in the air" in `--event` looks at every step of its tenth of a second and not only at both ends, because a bin that rode
  on a floating tree touched it only in between. Its limits are the same.
- Boards in the front lie across its way and roll like logs (`rubbish.js`).
- Frame times, medians of three runs each in turn against the code before point 6b, processor at 93 % from other work, card at 5 to 8 %
  before and after, with a solver step: street 26.3 and 22.9 ms, flood 25.1 and 24.4 ms. No extra cost is seen, but on a PC this busy
  the numbers say little: measure again on a quiet one.
- Point 7, trees that bend over slowly: built. The pure step is `src/damage/bend.js`, the woods `src/city/wood.js`, what the card draws
  `src/city/bending.js`, the water at each plant `src/damage/trees.js`.
  - Cause: as the plan said, `push` in the leaf material. Street trees also broke off at the first touch of the water, so none ever bent.
  - Stem: angle and angular speed per plant, pushed by depth times speed squared on the wet part of stem and crown, held by stiffness
    (radius to the fourth over height), braked by the water. Overloaded, the root gives way slowly: that part stays, the rest swings back.
    The crown hangs on a softer spring, lags and swings after. Palm leaves on the side of the current fold over the crown.
  - The water at a tree is also looked for 2 m up the current, because the copy is 6 to 8 steps old.
  - Stem and crown turn along two arcs and keep their length. The tilt of the root turns the piece itself, so a tree that is torn out
    starts as a body with the pose, the bend and the speed that it had. It is torn out by its tilt (0.38 to 0.63 radians), no longer by a load.
  - Bushes, pots and grass have a light, quick version in the same table.
  - Largest step in 1/60 s, before and after: palm 8.9 and 0.9 degrees, street tree 9.8 and 1.2 to 1.5, yard tree at least 4.4 and 1.1. All
    59 trees: 2.4. From 3 to 30 degrees: 0.77, 0.48 and 0.50 s. `--trees` (new) allows 3 degrees a step and asks for 0.4 s,
    `tests/bend.test.js` has the pure step. 27 of 30 street trees are torn out by 75 s, palms stay at a lean of 15 to 30 degrees.
  - The new bends moved other bodies a little and showed two old faults. A beam of 19 m was held up by water five metres beside its end:
    long things now have four places along their length where they float. The box of a tree's crown stood in the house beside it and was
    thrown 0.5 m in one step: it is 0.07 of the height now and not 0.17.
  - Time on the card, medians of two runs each in turn, processor at 33 to 65 %, with a solver step, before and after: street 20.4, 22.3 and 18.1,
    20.9 ms; flood 21.5, 18.5 and 17.4, 21.1 ms. No extra cost is seen in that noise. Measure again on a quiet PC against 14 ms.
  - Open: the pose of a standing tree's collider stays upright. A yard tree still vanishes once water stands 0.3 m over its top.
- Point 8, the flaws in the pictures: built, the rubbish in the air with point 10.
  - Foam in patches: fixed (`stir.js`, `dress.js`). Not the huts made them but the parasols and sunbeds, 48 light things in rows that
    each churned like a car. What a body churns now goes by its mass (`churnOf`, test in `damage.test.js`), and eddies that travel with
    the water tear foam apart, so a patch does not keep the edges of what made it.
  - Line at the sea wall: fixed (`drawn.js`). The solver lifts 3.2 m of water at 17 m/s by 1.2 m within one cell over the step of the
    promenade. The drawn level is evened out over steps of the ground under deep water (`bank`). Mean height of the line along the
    shore, 47 to 55 s: 0.61 to 0.94 m before, at most 0.28 m now. `--event` allows 0.45 m.
  - Stairs in the wet mark: fixed. Two causes: a splash lifted the mark of one cell metres over the next (`dress.js`, now evened out where
    it is steeper than `UNEVEN`), and `weathered` dropped neighbours at a hard limit (`highestAt` in `weather.js`, now weights). Largest
    step in 0.1 m of wall at 79 s: 2.02 m before, 0.03 m now; places over 0.15 m: 3.6 % and 0. `--event` allows 0.5 %. The mark of
    splashes on the houses at the sea is lower than before and close to the highest flood.
  - Box of spray: fixed (`spray.js`). The wall of the hut went on throwing water while the flood ran over it and while it fell. Now a
    wall throws at the first blow and as long as it stands out of the water. Over something low the burst opens sideways and flies inland. The
    burst of a falling house starts in a round place at the surface and fades; it uses the drops kept for walls, because the crests in the
    bay use up the others. Torn sheets have a ragged outline. New drops at the hut at 47 s: 896 before, 0 to 40 now, 100 allowed in `--event`.
  - Palm crown: built (`bending.js`, `bend.js`, `plants.js`). Every leaf knows its own heading, swings round to the current or folds over or
    under the crown by its shorter way, is pressed narrow and flutters. The crown is pulled as soon as its hanging leaves reach
    the water (`hangs`), about 0.6 s from round to streaming. `--trees`: largest step 1.9 degrees of 3, a test in `bend.test.js`.
  - Seen on the way and left: parasols drift in their rows, open, for seconds; thin grey mist lies on parts of the front where the sea wall breaks.
  - Time of a step with a picture, two runs each in turn, processor at 64 to 86 %, before and after: front 24.5, 25.4 and 27.6, 26.9 ms; flood
    24.3, 25.2 and 25.9, 25.1 ms. Measure again on a quiet PC.
- Point 9, the look of the water on land: built. The clear sea is drawn by `src/water/bay.js` with the old code, the flood by
  `src/water/flood.js` (where one ends and the other begins: point 10). `surface.js` keeps the coordinates and the light.
  - Causes, each switched off alone and then all together at 47.1 s (hut) and 49.2 s (`front-side`). All four are true, none is enough alone:
    - Foam and the ridges of `chop` do most of it. Without foam the wall is wet brown at once, without ridges the clods are gone.
    - The matt surface (`silty`) shows only when the foam is gone, because foam lay over nearly all of the water.
    - The light body makes sand of whatever is left, most of all from above and at 60 to 170 s.
    - More than the plan said: the foam field was one even value over the whole flood, so no threshold could give it a structure.
    - The fur came from the coordinates: a pattern laid by height, or seen from above, is pulled long where the wall is steep or runs out flat.
  - Water: about half as light as before, full mirror of the sky, the moving waves of the sea (`createSeaTiles`) carried by the current
    instead of ridges. The sun is thrown back with 1.8 % and not 4 %, and its second image in the sky picture is limited: no white blots.
  - Foam (`dress.js`, on land only): made in places that stand still, so the current draws it out into streaks, behind things, on steep
    slopes and at the front. Thin foam goes faster than thick, so patches keep their edges and leave open water between them.
  - Wall: patterns are laid by the drawn slope, with a longer way at foot and top. Torn foam at crest and foot, wet brown water between.
  - Water piled up at house fronts: foam runs down it in streaks and it glitters. No smooth cliff any more.
  - Mean brightness of the water in the pictures, 0 to 255, before and after: hut 140 and 115 (darkest tenth 104 and 69), palms 140 and 125
    (100 and 76), wall from the side 109 and 77, pile at a house 127 and 73, street at 74 s 104 and 72.
  - The bay: the picture of the wave at 40.4 s differs from the old one by 2.54 of 255, two runs of the old code by 2.51 (spray).
  - `--flicker`: 0.98, 0.36 and 2.52 % in the bay as before, 1.10 % in the street (3.8 % before).
  - Time of a picture alone, medians of three runs each in turn, processor at 48 to 89 %, before and after: bay 11.1 and 11.1, hut 16.9 and
    14.6, side 13.9 and 11.2, flood 14.9 and 12.1 ms. With a step: hut 28.2 and 24.5, flood 26.7 and 22.6 ms. Each pixel now pays for the
    bay or for the town and not for both. Measure again on a quiet PC.
  - Tried and dropped: foam pushed about by the waves under it (noise of single pixels), a thin veil of foam between the nets (dirty
    glass), mirrored houses in the front itself (dots at its edge).
  - no check: whether water looks like water is judged on stills. `--flicker` covers the motion of the wall.
  - Open, what still gives it away:
    - Close to fast water the glints are soft and a little hatched, because the smoothing over pictures smears what runs at 15 m/s.
    - The middle of the wall is soft from 2 to 5 m: large round folds with little that is small on them.
- Still open after 6b:
  - `--flicker` follows only 4 m of front in the street, so its 1.1 % says less than the numbers of the bay.
  - Some torn sheets look like small leaves when they fly close by.
- Point 10, the last flaws in the stills: built.
  - Black hole: fixed (`roofs.js`, `writer.js`, `buildings.js`). It was no water but the gable of a fallen timber house. `triangle` does not
    turn a face by its normal as `quad` does, so the gable at one end of every pitched roof was wound the wrong way round: black from
    inside, missing from outside. Five such holes were in the stills of six fallen houses, and standing houses were open under the roof
    at that end. The gable goes through `quad` now, and the gables and walls of houses that can fall have a back. A test in
    `scene.test.js` looks at every triangle of the houses: 155 faced the wrong way (2560 square metres), now none.
  - Rubbish in the air: fixed (`rubbish.js`). It was rubbish and no body. Where the crest leans over its foot, the surface faces the ground:
    a piece pushed in against that came out up to a metre over the water, and boards that lay on it stood on end. The direction never
    points down now and is never quite level (`STEEPEST`). Second cause, from 48 s on: water thrown up at a house front stood over the
    sinking floor of its hall, and pieces went in there up to 21 m high. They climb 4 m at most now (`CLIMB`).
    `rubbish-check.js` measures every floating piece against the drawn water. From 46 to 60 s, before and after: 0.32 and 0.06 % over 0.4 m
    above it, boards with an end 1 m over it 238 and 35, the highest 21.1 and 2.6 m. `--event` allows 0.15 % and 4 m.
  - Sandy strip: fixed (`surface.js`, `brown`). What decides is the mud in the water and no longer the place: from 0.37 to 0.48 on, where
    it is over 2 to 3 m deep or full of mud (the calm bay has muddy patches too), and not where a wave breaks. The flood on land is as it
    was. The wave at 40.4 s differs from point 9 by 2.60 of 255, two runs of the old code by 2.51; calm sea 0.21, drained bay 0.45.
    no check: whether brown water looks like sand is judged on stills.
  - Foam at house fronts: fixed (`flood.js`, `piled`). Only on steep water behind the front, the net of the foam is mixed with its fine
    grain and with broad noise, and its edge is soft and of uneven width. No more reads of textures than before.
    no check: whether foam looks like veins is judged on stills.
  - Open:
    - At 120 s from high above, small light patches stay in the bay where waves break in the brown water.
    - The glitter of the sun on brown water now reaches out into the bay, seen from high above on the right.
    - Time on the card was not measured. A pixel pays for both shaders only in the band where the water turns brown.
- Fresh review of the second round: ship, three findings of medium and three of low weight, all fixed.
  - Under the curl of the bay wave the picture was brown in clear air (paused at 38 to 41 s). `cover.js` counts the sheets of water over
    the camera with a sign now: facing up 1, facing down -1. `--event` looks for places at 38.2 s that are dry at y = -1 m under water at
    y = 1 m: 3 of 29 now. When every sheet counted as water there could be none.
  - `--camera` asks the picture itself too, ten times a second from 44 to 54 s, whether it is brown: never, in 67 to 120 pictures per viewpoint.
  - `--flicker` allows 2.2 % in the street and not 4.5 %. It is 1.10 % now and 8.73 % with a pattern that jumps by 0.25 m. The review wanted
    it to fail without the softening on land: it does not, the front stays at 1.1 % then, at any threshold from 4 to 14 of 255. So the
    softening gives the street front its shape and no longer keeps it from flickering.
  - On this code: `npm test` 52 of 52, `--event`, `--flicker`, `--camera` and `--pause` pass. `--trees`, `--fall` and `--solver` passed on
    6a9e031 and nothing that they look at has changed since.

### Final numbers and look (786502b)

- Speed, RTX 5070 Ti, on the evening of 2026-12-24 with other projects' heavy runs held back:
  - `--speed=street`, 1920 x 1080, no frame limit: 145.8 pictures a second (calm 149, wave 147, flood 143, drain 146), 99 % under 20.0 ms,
    picture scale 1. Pictures with a step of water, bodies and damage: 14.6 ms on average. 19 of 148,898 took over 33 ms, the longest 95 ms at 49.3 s.
  - Without a frame limit the page draws so many pictures that the event runs at a fifth of its speed, so one viewpoint takes 17 minutes.
    `--speed` was therefore not run at `beach` and `above`. Sampled there for 1.6 s each at 4, 38, 46 and 66 s: beach 145 to 185 a second,
    99 % under 13.6 ms; above 132 to 170, 99 % under 15.1 ms. The drain was not sampled there.
  - `--pace` at 60 pictures a second: 210 s of the event took 210.3 s, the slowest 10 s took 10.12 s. Another project drew on the card meanwhile.
  - `--start` passes with its large window: 2560 x 1440, 70 a second in the flood, 12.0 s of the event in 12 s, picture scale 1.
- Played on over 210 s to 214 s and started again with R: the clock runs, and after a restart all 17 buffers equal the first start.
- Realism list, from 18 of the 42 stills, seen on contact sheets at half size:
  1. Yes. Dark brown and opaque, foam in streaks and nets, boards and roofs in it. From high above it is nearly free of rubbish.
  2. Yes: a breaking wall in the bay, a wall as high as the ground floor in the streets, with cars on it and wreckage before its foot.
  3. Yes.
  4. Mostly. At walls in calm flood the foam margin is thin.
  5. Mostly. Side walls without windows are plain up close, and the last water after the drain is smooth over tens of metres.
  6. Yes.
  7. Yes at the front and at houses. In the standing flood boards lie rather evenly.
  8. Yes, water mirrors houses and sky.
  9. Tide marks, open ground floors, leaning palms and wreckage yes. The lower town still stands under shallow brown water at 210 s.
  10. The bay wave, the front in a street, the shore after the drain and the flooded streets could pass at half size. What gives the
      others away: clean car paint in the front, plain walls, and the soft middle of the wall from 2 to 5 m.

### No walls of water (#5453, built)

- Seen by the owner on 2026-12-25: along the shore the water stood as a smooth step metres high, higher on the side of the town.
- Cause: the simulation and not the drawing. The wave that the houses throw back runs out to sea against the water still coming in.
  Shallow water equations give such a step no width, real water tumbles over about five of its depths. At 59 s drawn steps of over
  1.5 m in 4 m covered 4787 m2, in the simulation 5230 m2. Most of that water ran up the step, so no foam was made either.
  Now it is 2049 m2 at 59 s: less than half, not gone. It is a slope of 3 to 4 m in 4 m at its steepest and no step of 8 to 12 m.
- `src/water/roller.js` (new): at every step, on a 1 m grid, momentum is mixed where water is pressed together, over 1.3 depths. No water
  is made or lost. Not in the wave that comes in through the bay, and not where a cell became wet less than 0.15 to 0.6 s ago, because
  the front in the streets is meant to be steep.
- What tumbles is told to `dress.js`, `flood.js` and `surface.js` (foam), `shape.js` (lumps) and `spray.js` (drops). The foam there rises only
  to a share of its own that differs from place to place, because with one share for all it was one white sheet like snow. The review
  still found it so before the blue house at 49 s, so the shares are lower now and brown water shows between torn foam.
- `spray.js`: a dying crest in the brown bay throws mist only where it foams. Mist hung there as a white ball over smooth water.
- Heaps against the house fronts at the hit are lower: at 49 s a fall of over 5 m within 8 m on 507 m2, it was 1638 m2. The highest water at
  a front is still 9 to 12 m over the street for a second or two. That is the run-up of a wave this fast and stays.
- `drawn.js`: a wave that tops a house for a moment runs out over the roof. The film on the roof was drawn at its own level where no
  street was near, and lay there as a snake of water 1 to 2 m thick with an upright end.
- New checks in `--event`, read every second up to 75 s. All six fail on b8f5ac0. Steep is drawn water that rises over 2.5 m in 4 m.

  | | now | b8f5ac0 | allowed |
  |---|---|---|---|
  | steep, open ground, 50 to 54 s | 939 m2 (51 s) | 1953 m2 | 1200 m2 |
  | steep, open ground, from 55 s on | 220 m2 (56 s; none from 80 s on) | 2508 m2 | 400 m2 |
  | longest unbroken run of it, 50 to 54 s | 52 m | 109 m | 75 m |
  | longest unbroken run of it, from 55 s on | 20 m | 228 m | 40 m |
  | steep within 10 m of the sea wall | 198 m2 | 679 m2 | 300 m2 |
  | water on roofs that ends upright | 13 m2 | 143 m2 | 40 m2 |

- `limit` in `scripts/checks/report.mjs` takes the number of the broken state too and refuses a limit that this state would pass, because
  three reviews in a row found such checks.
- `--event`, "nothing hangs in the air", now looks along the middle of beams too. A beam of 19 m lay over a crest with both ends out, and
  the check knew only its ends.
- Speed: `--pace` passes, 210 s of the event take 210.4 s at 56 pictures a second. A step of the event costs 10.2 ms with the new mixing and
  10.6 ms on b8f5ac0, measured in turns, so no difference that can be measured.
- Not passed today: the large window of `--start`, 2560 x 1440, wants picture scale 1. It fell to 0.72, and on b8f5ac0 to 0.6 the same
  evening. In turns with b8f5ac0 both ran at 40 to 50 a second while the card was half idle and Unity and a virtual machine ran on the PC. Repeat it on
  a free PC. All other parts of `--start` pass.
- Repeated on 2026-12-25 on a free PC (#5463), on 61fb3f1: all of `--start` passes. Large window: 2560 x 1440, 68 pictures a second in the
  flood, 12.0 s of the event in 12 s, picture scale 1. The drop came with the load of the other programs.
- What stays a compromise: the simulation knows one height for each place, so the thrown-back wave cannot curl over. It is a foaming
  slope and not a breaker. The tumbling is a rule for how momentum spreads and not a simulation of the eddies in it. Between the
  patches of foam that slope is bare brown water in places, seen best at 55 to 63 s.

### Sound (#5473, built)

The first plan left sound out. The owner asked for it on 2026-12-25, on by itself as soon as the browser allows it, without music.

- `src/sound/field.js` reads ten times a second how much the water breaks and runs in cells of 20 m. `levels.js` makes the loudness, tone and
  side of nine loops from that and from the place of the camera, and picks single sounds for what breaks. `mixer.js` plays them, on the page or
  into a file. `sound.js` holds loading, the first press, pause and the hidden tab.
- By the time of the event and not by the water: calm sea, gulls, rumble, and how the drain fades. The simulated town still drains fast at 200 s.
- Files are fetched after the first picture, 1.56 MB. No AudioContext is made before the browser allows it, because Chrome warns about each.
- Silent one second after the last picture, because a frame scrolled out of view or a lost graphics card ends the pictures without hiding the page.
- `tests/sound-switch.test.js` holds the first press, pause, hidden tab, end of the pictures and restart, with a made-up browser. `--pace` plays
  with sound now and fails when it hears none.
- Loudness over 5 s, in dBFS, rendered from one recorded run of the whole event. Highest peak -2.0 dBFS:

  | | calm, 0 s | hit, 45 to 50 s | flood, 90 s | end, 195 s | whole, LUFS |
  |---|---|---|---|---|---|
  | beach | -27.7 | -13.3 | -21.7 | -34.0 | -20.8 |
  | street | -31.6 | -12.9 | -22.0 | -38.6 | -19.1 |
  | above | -34.9 | -17.5 | -25.7 | -44.4 | -23.1 |

- Speed with the sound on: `--pace` passes, 210 s of the event take 210.6 s at 59 pictures a second, the slowest 10 s take 10.26 s.
- no check: whether it sounds like a tsunami is judged by ear.
