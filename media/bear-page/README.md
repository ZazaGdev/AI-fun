# POV: You Are a Bear, for its page (#5484)

| What | Where |
|---|---|
| Web build, 37.5 MB in 99 files: `index.html`, `assets\`, `models\`, `textures\`, `LICENSES.txt` | `D:\SideProjects\AI-fun\media\bear-page\build\` |
| Credits and licences | `D:\SideProjects\AI-fun\media\bear-page\CREDITS.md` |
| Four stills, 1920 x 1080 (PNG and JPG), and the link preview 1200 x 630 | `D:\SideProjects\AI-fun\media\bear-page\stills\` |
| Film, 57 s, 1920 x 1080 at 60 pictures a second, with the game's own sound (237 MB) | `D:\SideProjects\AI-fun\media\bear-page\films\bear-day.mp4` |
| The same film for X, about 130 MB | `D:\SideProjects\AgentDeck\docs\social\2026-12-26-bear\bear-day-x.mp4` |

Stills: `1-waking` (the stretch in the cave), `2-leap` (a salmon over the falls; also the link preview
`share-1200x630.jpg`), `3-catch` (the salmon in the mouth), `4-home` (the way back to the cave at sunset).

## The one thing the server must do

**Every file of the build has to be sent with `Access-Control-Allow-Origin: *`.** The page runs in a locked frame, which
has no address of its own, so the browser counts all its files as foreign. Tried without the header: the page stays at
"Loading" for ever, and says nothing else.

## What the visitor sees

One day of a bear through its own eyes: it wakes in a mossy cave, stretches, stands up, walks through a fir forest to a
waterfall, catches leaping salmon with its mouth, walks home at sunset and falls asleep. Then day 2 begins, and so on.
The fishing ends at 10 fish or after 38 s; a whole day takes about a minute and a half at the most. It is easy on
purpose, and there is no blood. No music.

| Key or button | What it does |
|---|---|
| Click or Space | gets the bear up (it gets up by itself after a while) |
| Mouse, or A, D and the left and right arrows | looks around, except while fishing |
| Click on or close to a fish | catches it; the pointer is a small paw there |
| Space while fishing | takes the fish nearest to the pointer |
| P | pause |
| M | sound off or on |

`index.html?from=fishing` starts at the waterfall, `index.html?from=sunset` at the way home.

## What the frame needs

`sandbox="allow-scripts"` and no `allow` attribute.

- Sound begins with the visitor's first click or key inside the game, so `autoplay` is not needed.
- The M choice is not remembered inside the locked frame, because the frame allows no storage.
- Keys reach the game once the frame has the focus (the site gives it, or the first click does).
- All addresses are relative: it runs from any folder. It asks for no outside address.

## What it needs

A computer with a mouse, a current Chrome or Edge with WebGPU, and a fairly strong graphics card. Measured only on one
PC with an NVIDIA RTX 5070 Ti.

**Loading:** about 16 s on that PC with the card free, 20.6 s in the locked frame while other work kept the card at about
80 %. Both from a local server, so **without the download**. The page shows only the word "Loading" and the step it is
on, on a dark ground. The site takes its own loading picture away when the game first draws, or after its limit of 25 s:
with the download many visitors will reach that limit first.

**Download:** 37.5 MB, and hardly less when the server compresses, because pictures and sounds are packed already. The
page asks for the sky (4.5 MB) twice while loading: with a `Cache-Control` that allows keeping it, the second time costs
nothing; without one it is 42 MB.

## Without WebGPU

Tried by taking `navigator.gpu` away in Chrome: the page says "This page needs WebGPU: open it in a current Chrome or
Edge with hardware acceleration switched on." and nothing else happens. It does not tell the site that it is drawn, so
the site's loading picture stays over this text until its 25 s are up or the visitor presses to see it now.

## On a phone

Not made for phones, and **no real phone was tried**. An emulated one (Chrome, 390 x 844, touch) on the same PC loads,
a tap gets the bear up, and the picture fills the narrow screen. Catching by tap was not tried, there is no way to
pause or mute by touch, and a phone's graphics card is much weaker.

## What was checked, and how

`node media/bear-page/frame-check.mjs` in `D:\SideProjects\AI-fun`: this build served from `/some/sub/folder/` with the
site's two headers and its drawn report, in the locked frame, headless and muted. All of it passed on 2026-12-26:

- It loads, tells the site that it is drawn, a click gets the bear up and starts the sound, clicks on two fish catch two
  fish, P and M work, after the night day 2 begins, nothing in the console, no outside address.
- Without the header, without WebGPU and on an emulated phone, as described above.
- The check jumps to the fishing and to the night. A whole day played through, 10 fish, passed on the same code before
  (`npm run play` in `bear\`), as did the 207 tests of the game.
- Not checked: that there is no sound before the first click in the frame, because the check's own calls count as one.

## Not tried

Real phone, tablet, weak or integrated graphics, laptop, AMD or Intel card, Safari, Firefox, Edge, the real website
(headers are copied, the server is local), and a real slow connection.

## Numbers

Counted on 2026-12-26 at 21:22 with `python media/bear-page/count.py` from this PC's session logs, at API list prices of
that day. The film and most of this folder are in it.

| | Tokens | of them written | Cost at API prices |
|---|---|---|---|
| Opus 5.6: plans, decisions, checks, reviews, small repairs, the film | 84.9M | 0.48M | $50.11 |
| Sonnet 5.6: the building | 172.3M | 1.60M | $45.60 |
| **Together** | **257.1M** | **2.08M** | **$95.70** |

- **Time worked: 8.6 h**, in which a model was at work; breaks of over 10 minutes are left out. (The Minesweeper page
  leaves out breaks of over 15 minutes, so the two times are not counted quite alike.) From the first minute to this
  folder it took from 19:14 on 2026-12-25 to 21:22 on 2026-12-26, with the owner's night and answers between.
- Tokens are mostly the same conversation read again from the cache at each step, which is the cheap kind; "written" is
  what the models wrote.
- It was paid by a subscription; the cost is what the same work costs at list prices.
- Say it as it was: **Opus 5.6 planned and checked, Sonnet 5.6 built.**
- 12,559 lines: 9,358 of the game, 2,342 of tests, 859 of tools.
- Outside material: three.js, and CC0 pictures, models, sky and recordings (`CREDITS.md`). So never "no assets".
- The film was taken from the game picture by picture, with planned clicks and a larger pointer, and two fades leave out
  the middle of the walk and two of the ten fish. Call it footage from the game, not a live screen recording.

## Speed

NVIDIA RTX 5070 Ti, 1920 x 1080, headless Chrome, the last whole day played: usually 13.8 ms a picture, 99 of 100 under
21.0 ms, the longest 34.8 ms. On a slower card the game lowers the sharpness of the picture by itself. Two earlier runs
had single pauses of up to 0.4 s at changing places, probably from other work on the PC, not proven.

## Making it again

In `D:\SideProjects\AI-fun\bear`:

    npx vite build --outDir ../media/bear-page/build --emptyOutDir

That empties `build\`: afterwards write `build\LICENSES.txt` again (the text of `node_modules\three\LICENSE` under a line
naming three.js 0.188.0). Then, in `D:\SideProjects\AI-fun`:

    node media/bear-page/frame-check.mjs

About 2 minutes. `--only=card|no-header|no-webgpu|phone` runs one part, `--shots=<folder>` keeps screenshots. Stills:
`npm run look -- <folder> --only=stretch-peak,leap,catch-strip,home-1` in `bear\` (`3-catch` is `catch-strip-4`). Film:
`node scripts/film/film.mjs <folder>` in `bear\`, 18 minutes.
