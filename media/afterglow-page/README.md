# Afterglow for its page (#5476, #5557)

| What | Where |
|---|---|
| Web build: one page, `index.html`, 758,098 bytes (211 KB gzipped), and `LICENSES.txt` | `D:\SideProjects\AI-fun\media\afterglow-page\build\` |
| Credits and licences | `D:\SideProjects\AI-fun\media\afterglow-page\CREDITS.md` |
| Four stills, 1920 x 1080 (PNG and JPG), and the link preview 1200 x 630 | `D:\SideProjects\AI-fun\media\afterglow-page\stills\` |
| Film, 1920 x 1080 at 30 pictures a second, with sound, 82 s, 126 MB (see "The film") | `D:\SideProjects\AI-fun\media\afterglow-page\films\afterglow-full-play.mp4` |

Stills: `1-first-bullet` (the station, the first bullet hangs in the air), `2-flying-gun` (a bot breaks, the empty
hand reaches for the gun that flies out of it),
`3-thrown-book` (the reading room; also the link preview `share-1200x630.jpg`), `4-stacks-open` (the wall of shelves has
rolled apart).

## What the visitor sees

A small first person shooter in which time almost stops while you stand still, and runs when you move, shoot or throw. One
hit ends you, one hit breaks a bot. Two places:

1. **First train**, a raised city station in the morning. You begin with a gun of four rounds; eight bots, four of them step
   out of the train. An empty gun is thrown, and the next one is caught out of the air.
2. **Reading room**, a library at noon. You begin with a heavy book to throw; nine bots. Half way through the wall of rolling
   shelves opens.

After a won fight it plays again at full speed, and a click, also during that replay, goes on to the other place.

Wording: a tribute, **"Inspired by SUPERHOT (2016). Not affiliated with its makers."** (the start screen says so too). Never
"clone" or "official".

| Key or button | What it does |
|---|---|
| W A S D or arrows | move |
| Mouse | look |
| Left button | shoot; with an empty gun or a book, throw |
| Right button | throw what is in your hand |
| R | start again |
| M | sound off or on |
| Esc | pause; a click goes on |

## What the frame needs: please allow the mouse lock

**This is the one thing to change on the site.** The game is made for a caught mouse. In the frame as the site has it now
(`sandbox="allow-scripts"`) it does run, but the browser refuses to catch the mouse: the view turns only as far as the
pointer moves, then goes on turning while the pointer is in the outer 12 % of the picture, and a pointer that leaves the
frame clicks on the page beside it. It can be played, but not well.

For good play, for this game:

1. the frame: `sandbox="allow-scripts allow-pointer-lock"`
2. the header of the game's files, if it has one: `content-security-policy: sandbox allow-scripts allow-pointer-lock` (the
   stricter of the two wins, so both have to say it)
3. the frame's address ends in `#lock`: `.../index.html#lock`. Without it the game does not ask for the lock, because a
   refused request would write an error into the console.

`allow-pointer-lock` gives the frame no storage, no origin and no access to the page around it; Esc always lets the mouse go.
Locally both ways were tried with the site's header and drawn report (see "What was checked").

- `#2` begins in the reading room, `#lock&2` does so with the mouse lock. It works inside the frame. Nothing in the game
  speaks of it, so the page may offer it as a second button, or leave it out.
- `#check` opens hooks for the game's own checks; leave it out of any address on the site.
- Sound begins with the visitor's first click. The M choice is not remembered in the locked frame.
- Keys reach the game once the frame has the focus. It runs from any folder and asks for nothing but its own page.
- Esc in full screen: the browser may leave the full screen and the mouse lock together. The game then pauses and a click
  goes on. Not tried on the site.

## What it needs

A computer with a mouse and a keyboard and a current Chrome. It draws with WebGL 2. Measured on one PC with an NVIDIA card.

**Loading:** about 4 s in the frame on that PC, from a local server; the download is small. Most of it is building the
station. No loading screen of its own, so the site's loading picture covers it.

## On a phone, and without graphics

It says one sentence and does nothing else: "Afterglow needs a mouse and a keyboard." or "This browser cannot draw the
station. Turn on hardware acceleration or try a current Chrome, Edge or Firefox."

**In both cases it never tells the site that it is drawn**, so the site's loading picture stays over the sentence until the
site's own limit. Better that the page itself says on a phone that a mouse and a keyboard are needed.

## The film

The owner playing both places, with the replay after each fight, without a cut and at its own speed. H.264 with AAC sound,
82.2 s, 125,795,752 bytes, so make a smaller copy for the page. Original music made for this film, nothing licensed, with the
game's own sounds under it; -16.0 LUFS, true peak -1.6 dB. Small text at the top centre: "The morning waits while you stand
still." at the start, "AFTERGLOW" at the end.

**The owner has not watched this version yet: do not publish the film before their yes.** The page need not wait for it.

## What was checked, and how

`node D:\SideProjects\AI-fun\media\afterglow-page\frame-check.mjs` (about a minute): this build from `/some/sub/folder/` with the site's
header and its drawn report, headless and muted, three times: in the frame as the site has it now, with the mouse lock, and with
the lock in the second place. In each: the frame says it is drawn, a click begins, the mouse is caught or not as it should be,
Esc pauses, a click goes on, M, nothing in the console, no request to another address. Then a phone (emulated) and a browser
without graphics.

`npm run check` of the game on this very build: the parts `frame`, `onward` (from the station to the reading room and back, the
lock kept) and `throwing` passed on 2026-12-27; one line was not run (whether the right button opens the browser's menu under
the mouse lock, which a headless browser cannot show; without the lock it opens none). The build is byte for byte the one the
whole check passed on 2026-12-26.

## Not tried

The real website, a real phone, a tablet with a mouse, laptop, touchpad, AMD, Intel or weak graphics, Safari, Firefox, Edge. The owner
has played both places through in Chrome on this PC.

## Numbers

Counted with `python D:\SideProjects\AI-fun\media\afterglow-page\count.py 2026-12-26T19:53:30+00:00` from this PC's session logs, at API
list prices of 2026-12-27. Minefield, made in the same sessions, and the video are left out.

| | Time worked | Tokens | of them written | Cost at API prices |
|---|---|---|---|---|
| **Game, whole** | 8.7 h | 181.4M | 1.70M | $66.30 |
| of it Opus 5.6: plans, decisions, checks | | 38.9M | 0.20M | $22.44 |
| of it Opus 5.6: fresh reviews | | 6.4M | 0.11M | $6.65 |
| of it Sonnet 5.6: the building | | 136.1M | 1.39M | $37.22 |

- Time worked: time in which a model was at work, breaks of over 15 minutes left out. By the clock from 18:57 on 2026-12-25 to
  23:51 on 2026-12-26, with the owner's night and answers between.
- Tokens are mostly the same conversation read again from the cache at each step (the cheap kind); "written" is what the
  models wrote. Which steps belong to Afterglow is told by the words in them, so take the numbers as close, not exact.
- It was paid by a subscription; the cost is what the same work costs at list prices.
- **Opus 5.6 planned and checked, Sonnet 5.6 built.**
- 7,799 lines of code of the game, and 5,228 lines of tests, checks and tools.

## Speed

NVIDIA RTX 5070 Ti, 1920 x 1080, 2026-12-26, the slowest hundredth of the pictures: 4.3 to 6.7 ms at the station, 3.7 to 4.1 ms in
the reading room. On a slower card the game lowers the sharpness of the picture by itself.

## Making it again

In `D:\SideProjects\AI-fun\afterglow` (PowerShell):

    $env:AFTERGLOW_DIST = 'D:/SideProjects/AI-fun/media/afterglow-page/build'; npx vite build

That empties `build\`: afterwards write `build\LICENSES.txt` again (the text of `node_modules\three\LICENSE` under a line naming
three.js 0.188.0), then run `frame-check.mjs`.
