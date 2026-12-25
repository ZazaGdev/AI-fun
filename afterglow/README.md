# Afterglow

A small room of light, a first person shooter in the browser. The room is pitch dark, and what lights it are the trails of
the bullets, yours and theirs. Time almost stands still while you stand still and runs when you move or shoot. One hit ends
you, one hit ends a bot. When the last of five bots falls, the same fight plays again at full speed.

Inspired by SUPERHOT (2016). Not affiliated with its makers.

Everything is made by code: the room, the figures, the light and the sounds. No image, model or sound file is loaded.

## Start

    npm install
    npm run dev

Then open http://localhost:5220/ in a current Chrome, on a PC with a mouse and a keyboard. Other browsers are not tried yet.

## Controls

| Key | What it does |
|---|---|
| W A S D or arrows | move |
| Mouse | look (looking around costs no time) |
| Left button | shoot, one shot a press |
| R | start again |
| M | sound on or off |
| Esc | pause; a click goes on without a shot |

## In a frame

`npm run build` makes one file, `dist/index.html`, which runs from any folder, also in a frame with
`sandbox="allow-scripts"`. Such a frame refuses the mouse lock, so the view turns with the movement of the mouse and goes on
turning while the mouse is in the outer 12 % of the picture. A page that allows the lock
(`sandbox="allow-scripts allow-pointer-lock"`) says so with `#lock` at the end of the frame's address, because a request the
frame refuses would write an error into the console.

`npm run frame` serves the build in a locked frame on http://localhost:5220/ for trying it out.

## Checks

    npm test              the fight, the replay, the light, the sound switch: no browser needed
    npm run check         builds, then plays the page with real keys in headless Chrome, by itself and in a locked frame
    npm run look -- DIR   stills of the start, the first bullet, a full room, a bot, a hit, being hit and the replay

`check` has three parts, `page`, `frame` and `speed`. After `npm run build` they can run side by side, each with a port of its
own, such as `AFTERGLOW_PORT=5221 npm run check -- frame --built`. Run `speed` alone, because it measures the card.

`check` and `look` need Chrome and an NVIDIA card; the speed limit in `check` is set for an RTX 5070 Ti. They end with a
line per check, and a failed line names what went wrong.

`AFTERGLOW_PORT` changes the port from 5220.

## Layout

    src/sim/       the fight: fixed steps, no page, no clock, one seeded generator
    src/play/      input, real time into steps, the replay
    src/picture/   the room's shader, trails, figures, embers
    src/sound/     sounds worked out in code, and when they may play
    src/ui/        every title and text is in words.js
