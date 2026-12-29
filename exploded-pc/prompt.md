# Exploded PC prompt

Makes this scene for your own computer: your parts, the same studio, light, materials, way of coming
apart, slider, views, names and 20 second run. See it running with the parts it was made for:
https://zazagdev.github.io/AI-fun/exploded-pc/

**Have ready:** photos of your PC, the names of its parts, or both. Either one is enough. Good photos are
one from the front corner, one straight at the glass side and one from the back, with the lights on.

**You need:** [Claude Code](https://docs.claude.com/en/docs/claude-code) or another assistant that can run
commands and write files on your computer, Node.js 22.12 or newer, Git, and a current Chrome. It is a long job. Our
try, a PC with an air cooler and hardly any lights, given by part names alone, took Claude Sonnet about 20 minutes.

Start the assistant in an empty folder and paste the block. It asks for your photos and part names first.

`````text
Make a live 3D scene of my computer that comes apart in the air and goes back together, with exactly the look of
https://github.com/ZazaGdev/AI-fun/tree/main/exploded-pc but with my parts. Work in the folder you are in now.

STEP 1. ASK ME FIRST, THEN WAIT
Before anything else, ask me this in one message and wait for my answer:
"Send me photos of your PC (drop them here or give me their paths), the names of its parts, or both. One of the two
is enough. Useful parts: case, motherboard, processor, cooler, memory, graphics card, drives, power supply, and how
many fans sit where. Tell me the colour of the lights too, and whether a small screen in there should show a
picture of yours."
If I already gave you photos or parts together with this prompt, use those and ask only for what is missing.

STEP 2. WORK OUT THE PARTS LIST
- From photos: read the case, the count, size and place of the fans, the cooler, the card, the memory, every light and
  its colour, every screen. Photos beat what a product page says.
- From names: look up each part on its maker's page: outer sizes in mm, where the fans go, what comes in the box,
  how the inside is built. Use the web for this, not your memory.
- For what is still missing, take what is usual for that part and mark it as a guess.
- Write PARTS.md: each part, its size in mm, where the size comes from (photo, maker's page, guess).
- Show me the list in short with the guesses marked, and ask in ONE message about whatever would change what I see:
  fans, lights, cooler, colours. If I say I do not know, keep your guess and go on.

STEP 3. TAKE THE CODE, NOT ONLY THE IDEA
The same look comes from the same code. Get that one folder and make it mine:
    git clone --depth 1 --filter=blob:none --sparse https://github.com/ZazaGdev/AI-fun.git source
    git -C source sparse-checkout set exploded-pc
Copy source/exploded-pc to my-pc (LICENSE from source goes along, it is MIT), work only in my-pc, keep source to
compare with. Run npm install, npm test, and
    npm run look -- ../stills/original
which makes a still of each view. Look at them: this is the look to hit. Read README.md, then src/build/sizes.js,
src/build/parts.js and src/motion/paths.js in full before you change anything.

Keep as they are, because they are the look:
    src/look/studio.js        light, background, reflections
    src/picture/              glow, smoothing over time, film colours
    src/motion/apart.js, pose.js        how parts move; only take out code for parts I do not have
    src/motion/run.js         the times of the 20 seconds
    src/camera/, src/ui/, index.html    views, slider, buttons, keys, the way names are drawn
    src/look/materials.js     use its materials; add one only for a surface that is not there (wood, white paint)
Two things in these files may change: names of parts I do not have, and in src/camera/views.js and KEYS of
src/motion/run.js where the camera looks, its angle and its distance, so that my card, cooler and fan are framed as
well as the original ones.

Change to fit my parts:
    src/build/sizes.js        every size and place in mm
    src/build/parts.js        the list of parts, each with its home and its collision boxes
    src/build/*.js            the shapes: case, fans, cooler, card, board, small parts, supply and cables
    src/look/labels.js, boardface.js    the names printed on the parts
    src/ui/labels.js          the names shown in the air
    src/look/screens.js       what fan and pump screens show; if I have no screens, delete it and its use in
                              src/main.js and src/build/assemble.js
    BLUE in src/look/materials.js       the colour of the light lines
    src/motion/paths.js       the way each part leaves
    tests/                    parts.test.js counts MY parts; where another test names a part I do not have, name
                              my matching one and keep every limit

Measures: mm, origin in the middle of the case. +x is the front, +y is up, +z is the glass side towards the viewer.

STEP 4. BUILD IT, IN THIS ORDER
Run npm test after each step, make stills, open them and look at them before going on.
1. Case, fans and lights closed, with my sizes. Compare with my photos, or with the maker's pictures.
2. The inside: board, processor, cooler, memory, drives, card, then supply and cables.
3. The taking apart, then the views and the run.
Rules:
- Delete what I do not have, with its paths, names and tests. Never leave a part in because it was there.
- Same count and place of fans, same proportions, same colours as mine. Parts without lights get no lights.
- The original is lit from inside by its own fans. If my PC has few lights, add one or two soft neutral lamps inside
  the case with no visible source, dimmed as the case empties like the fans' lamps in pose.js, until board, cooler and
  card read as clearly in "side" as they do in the original. Compare brightness, not colour. Keep each lamp well clear
  of every part, or it leaves a bright spot there. Black fins may stay dark, but their edges must show.
- Real detail at 30 cm: bevelled edges, screws, thin fins, connectors, seams, as in the original parts.
- Parts leave the way they are mounted, in the order a builder takes them out: panels, cables, card, cooler, memory,
  fans, drives, processor, board. Nothing passes through anything, nothing pops, starts and stops are soft.
- The card, the cooler and one fan come apart one level further, as in the original.
- An air cooler has no radiator, hoses or pump: search all of src and tests for their code and remove it, and let the
  tower come apart into fans, fin stack with pipes, base and bracket. The view called "block" then shows the cooler,
  and so does that moment of the run.
- A thin ring made with extrude() needs walls thicker than twice its bevel, or its hole silently closes.
- TALL in paths.js spreads the parts up and down for phones and upright videos, and TALL_KEYS in run.js and TALL_APART
  in views.js aim the camera there. Fit them to my parts too and check with npm run look -- ../stills/tall --portrait.
- In the opened picture every part is seen from the main eye, gaps are even, nothing is cut off by the frame.
  A smaller case needs shorter ways; then bring the cameras of the views and the run nearer by the same share.
- Maker and model names in plain type only. Do not copy logos or artwork.
- My photos, faces, serial numbers, stickers and my room never go into the code or the page. A picture I give for a
  screen goes to my-pc/private/screen.jpg, which git ignores but a build contains. Without one the screens
  show the neutral rings.

STEP 5. CHECK, THEN SHOW ME
- npm test passes. Do not loosen a test to get there: move the part.
- npm run look -- ../stills/mine for all views, with --run=0,4.5,7,10,12.4,14.4,17,20 for the run, and with
  --only=apart --labels into another folder for the names: right names, none over another. Put closed, side and
  apart next to the ones in stills/original: same light, same contrast, same sharpness? Then next to my photos: right
  count, places, colours? Mend what is off and look again.
- Then start npm run dev and tell me: the address, the keys, what you guessed, and what is still weak.
Keys: drag and wheel, 1 to 7 for the views, Space for the 20 second run, L for the names, H to hide the bar.
npm run build makes a dist folder that runs on any static host. Publish nothing without asking me.
`````

## After it is built

- "The second fan at the front is wrong, look at photo 2" works better than "make it more real".
- For a video, press `H` to hide the bar and `Space` for the run, and record the window. The last picture equals the
  first, so it loops.
- Building in stages helps on a small plan: say "stop after the closed PC" and go on later in the same folder.
