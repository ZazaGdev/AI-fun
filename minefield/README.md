# Minefield

The old game of finding mines by counting, played on a meadow. A square is a sod of turf that tears out and flies off
to the side when you open it, the numbers are rusty signs, and a wrong click sets off the mines one after another. It is
drawn with [three.js](https://threejs.org) on WebGPU, in the browser.

The rules are the well known ones. This is a work of its own: it is not Microsoft's Minesweeper, has no connection with
Microsoft, and takes no code, picture or sound from it.

## What it needs

A current Chrome or Edge with WebGPU and hardware acceleration, on a computer with a fairly strong graphics card. Without
WebGPU the page says so and no game starts. It has been run only on one PC with an NVIDIA card: no weak laptop, phone,
Safari or Firefox.

## Start

In this folder, with a current Node.js:

    npm install
    npm run dev

Open the address it prints. `npm run build` makes the whole game as one page, `dist/index.html`, which also opens with a
double click.

For a website, build without the hooks the checks use (the output folder is emptied first):

    npx vite build --mode site --outDir <folder> --emptyOutDir

The licence text of three.js is at the top of the built page. It runs from any subfolder, and in a frame with
`sandbox="allow-scripts"` and no `allow` attribute.

## Keys

| Key or button | What it does |
|---|---|
| Left click | opens a square; on an open number with that many flags around it, opens the rest |
| Right click | sets a flag, or takes it off |
| Mouse wheel | zooms towards the pointer |
| R, or a click on the bell | a new field |
| M | sound off or on |

The field is 9 by 9 squares with 10 mines. The first click and the squares around it hold no mine. The sound begins with
your first click.

## Checks

    npm test
    npm run check

`npm test` runs without a browser. `npm run check` builds the game and plays it in headless Chrome, up to three browsers
at once; it needs an NVIDIA card and refuses to judge anything drawn on another. One part alone: `npm run check -- squares`
(the parts are listed in `scripts/check.mjs`). If port 5240 is taken, set `MINEFIELD_PORT`.

`npm run look -- <folder>` takes stills of set moments into a folder.

## Films

    npm run film -- <folder>
    npm run film:check -- <folder>

The first films one lost and one won game picture by picture from the built page, 1920 x 1080 at 60 pictures a second,
with the game's own sound, and joins them. The games are written down in `scripts/film/games.js`. `--only=lost` or
`--only=won` films one, `--preview` makes a quick small one. It needs `ffmpeg` on the PATH and the same card as the
checks, and a full run takes a while.

## Credits and licence

The surfaces and the sky are from [Poly Haven](https://polyhaven.com) and the recordings from
[Freesound](https://freesound.org), all CC0; the blasts are made by code from filtered noise and recorded earth. The
shapes and the movement are made by code. three.js is under the MIT licence. Every file with its author and source:
[docs/CREDITS.md](docs/CREDITS.md). The game's own code is under the MIT licence of this repository, see
[LICENSE](../LICENSE).
