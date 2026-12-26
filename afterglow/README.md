# Afterglow

A first person shooter in the browser, in two places: a raised city station in the morning and then the reading room of a
library at noon. Time almost stands still while you stand still and runs when you move, shoot or throw. One hit ends you,
one hit ends a bot.

At the station you begin with a gun of four rounds. An empty gun is thrown, and a thrown gun breaks a bot as a bullet does.
The next one you catch or pick up: a bot that falls lets go of its own, which flies towards you, and two more lie about the
station. Eight bots come: two are there, one comes up each stair, and then the first train slides in and four step out of
its doors.

In the reading room you begin with a heavy book. Throw it, break the first bot and take his gun. Rows of open shelves stand
across the room, and bullets pass through the gaps between the books, yours and theirs. The north side is a closed wall of
rolling stacks. Half way through they roll apart, four aisles open and bots stand at the end of them. Nine bots come.

When the last has fallen, the same fight plays again at full speed. A click, also during that replay, goes on to the other
place; R plays the same place again. After a hit, R or a click tries the same place again.

Inspired by SUPERHOT (2016). Not affiliated with its makers.

Everything is made by code: the station and the city, the reading room, the figures, the light and the sounds. No image, model or sound file
is loaded.

## Start

    npm install
    npm run dev

Then open http://localhost:5220/ in a current Chrome, on a PC with a mouse and a keyboard. Other browsers are not tried yet.

To try the reading room without winning the station first, add `#2` to the address (`#check&2` for the checks). Nothing in
the game speaks of it.

## Controls

| Key | What it does |
|---|---|
| W A S D or arrows | move |
| Mouse | look (looking around costs no time) |
| Left button | shoot, one shot a press; with an empty gun or a book it throws it |
| Right button | throw what is in your hand |
| R | start again |
| M | sound on or off |
| Esc | pause; a click goes on without a shot |

A gun or a book is taken by itself when your hands are empty and it is near. A gun with rounds is taken first.

## Sound

The shots, the throw and the catch, a gun coming down, the bots shattering and their pieces landing, and the sounds of each
place. At the station the train rolls, brakes and opens its doors, with a faint morning behind it all. In the reading room
there are the stacks rolling on their rails and coming to rest, the book fluttering, landing and being taken, loose pages
after a hit on books, a very faint air and a clock that ticks once in each second of world time. Sounds come from the side
and the distance they happen at, and slow down with time; the air of a place keeps its own speed. It is silent when paused,
on the white page between two places, when the page is hidden and after M.

## In a frame

`npm run build` makes one file, `dist/index.html`, which runs from any folder, also in a frame with
`sandbox="allow-scripts"`. Such a frame refuses the mouse lock, so the view turns with the movement of the mouse and goes on
turning while the mouse is in the outer 12 % of the picture. A page that allows the lock
(`sandbox="allow-scripts allow-pointer-lock"`) says so with `#lock` at the end of the frame's address, because a request the
frame refuses would write an error into the console.

`npm run frame` serves the build in a locked frame on http://localhost:5220/ for trying it out.

## Checks

    npm test              the fight, the replay, the input, the picture's shapes and the sounds: no browser needed
    npm run check         builds, then checks the built page in headless Chrome
    npm run look -- DIR   stills and strips of one fight into DIR, and the time a picture takes; --level=2 for the reading room

`check` has these parts. One or more can be named, such as `npm run check -- sound`.

| Part | What it checks |
|---|---|
| `page` | real keys and clicks, pause, restart, when the sound is silent, the build opened from the disk, the picture after a lost card |
| `frame` | the same inside a locked frame, and the right button under the mouse lock |
| `fight` | a lost fight, a won one and its replay |
| `throwing` | four shots, the throw, a gun taken by walking over it, a whole restart |
| `marks` | the mark at the edge for a bullet from outside the picture |
| `entrances` | bots ride in behind the shut doors of the train, and the leaves at the west end part for a bot |
| `sound` | every sound and a whole won fight of each place, rendered offline and measured: levels, lengths, left and right |
| `room` | the reading room: the book, the gun on the desk, the stacks shut and open, the clock, the pages, a won fight and its replay |
| `onward` | from the station to the reading room and back: the white page, the mouse lock, what is pressed on the page, a lost card |
| `speed` | the time a picture takes, draw calls and triangles in both places, and the longest picture when each big thing is first seen |

The other parts check the station.

Every run also checks that the build is one file under 2 MB that holds three's licence. `speed` runs alone and last,
because it measures the card. After `npm run build` other parts can run side by side, each with a port of its own, such as
`AFTERGLOW_PORT=5221 npm run check -- frame --built`.

Nobody hears a headless browser: the sounds are measured, and how they sound is judged by ear in the game.

`check` and `look` need Chrome; `speed` and `look` need an NVIDIA card, and the speed limit is set for an RTX 5070 Ti.
`check` ends with a line per check, and a failed line names what went wrong. `look` takes `--only=first,doors` for some of
its pictures; `ride` and `glass` show the bots in the train, `leavesbefore`, `leavesat` and `leaves` the west end as one
comes. All names are in `scripts/moments.mjs`, those of the
reading room (`--level=2`) in `scripts/moments-library.mjs`.

`AFTERGLOW_PORT` changes the port from 5220, and `AFTERGLOW_DIST` names another folder for the build than `dist`.

## Layout

    src/sim/       the fight and its level: fixed steps, no page, no clock, one seeded generator
    src/play/      input, real time into steps, the replay
    src/picture/   the station, the library, the city, the light, the bots and their pieces, trails, guns, books and the hand
    src/sound/     sounds worked out in code, which event gives which, and when they may play
    src/ui/        every title and text is in words.js
