# Tsunami

A tsunami reaches a small invented coastal town, live in the browser. Calm beach, the sea draws back, the wave breaks in
the bay, the flood runs up the streets with a second surge, houses give way, cars float off, and the water drains back
to the sea. It lasts about three and a half minutes, and the camera is yours the whole time.

Everything is three.js code: the water is a shallow water simulation on the graphics card (1800 x 1200 cells of half a
metre), the damage follows from its depth and speed, cars and broken parts are rigid bodies that float in it, and all
buildings, cars, plants and rubbish are built in code. There are no people in the scene and no downloaded models. The
town is not a real place.

## Start

    npm install
    npm run dev

Then open http://localhost:5200/ in a current Chrome or Edge. It needs WebGPU and a fairly strong graphics card. Loading
takes 10 to 18 seconds, then the event starts by itself.

## Controls

| Key | What it does |
|---|---|
| Drag the mouse | look around (double click locks the mouse, Esc frees it) |
| W A S D | fly |
| E and Q | up and down |
| Shift | four times faster |
| Mouse wheel | sets the flying speed |
| Space | pause and go on; the camera still flies while paused |
| R | start again |
| 1 to 5 | beach, street, above the town, behind the sea wall, rooftop; before the flood covers it, the camera rises by itself, unless you have moved it |
| H | hide or show the bar |
| M | sound on or off, like the button in the bar |

The sound follows the water and the camera: loud and bright beside the wave, soft and dull high above the town. A browser may refuse
sound until the page is clicked once. The button is yellow then and says so.

## Checks

    npm test                      the parts that need no browser
    npm run check                 water, damage, pause, restart, a wave that does not flicker, a camera that stays dry and trees that bend slowly, on the graphics card in headless Chrome
    npm run check -- --event      one part alone: --solver, --fall, --pause, --event, --flicker, --camera, --trees, --start, --pace or --speed
    npm run check -- --pace       plays all 210 s at 60 pictures a second and fails if it lags real time by over 5 %
    npm run check -- --speed=street
    npm run look -- <folder>      stills at fixed times and places, --only=flood,above for some of them

The checks want an NVIDIA card and port 5200, or another one named in `TSUNAMI_PORT`. Measure speed only while nothing else uses the card.

To hear a change of the sound without playing the event again, record its water once and render from that. The second needs no graphics card:

    node scripts/sound/record.mjs --trace <file>
    node scripts/sound/record.mjs --render <file> beach <out.wav>

## Sources

Textures, sky, sounds and libraries with their licences are listed in [docs/CREDITS.md](docs/CREDITS.md). How it was planned and
what still gives the picture away is in [docs/plan.md](docs/plan.md).
