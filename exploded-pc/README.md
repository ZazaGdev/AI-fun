# Exploded PC

A real computer as a live 3D scene in the browser. It floats lit up in a dark studio, comes apart in the air in the
order a builder would take it apart, and goes back together. The graphics card, the pump and one fan come apart one level
further.

**[See it live](https://zazagdev.github.io/AI-fun/exploded-pc/)** · **[Make one of your own PC](prompt.md)**

![The closed PC](docs/closed.jpg)

![The same PC taken apart](docs/apart.jpg)

Everything is made by code with [three.js](https://threejs.org). No model, image or sound file is loaded, and the page
sends nothing anywhere.

## Make one of your own PC

[prompt.md](prompt.md) holds a prompt to paste into Claude Code. It asks for photos of your PC, the names of its parts, or
both, then builds the same scene with your parts from the code in this folder.

## Start

    npm install
    npm run dev

Then open http://localhost:5240/ in a current Chrome or Edge. The page needs WebGPU and a real graphics card, the
commands Node.js 22.12 or newer.

| Control | What it does |
|---|---|
| Slider | takes the PC apart and puts it back |
| Drag, wheel, touch | look around, nearer and further |
| 1 to 7 | closed, side, apart, card, block, fan, back |
| Space | the 20 second run; its last picture equals its first |
| L | names on or off |
| H | hides the bar and the names, for a recording; on a phone a tap brings them back |

In a window taller than wide the parts spread up and down instead of to the sides.

`npm run build` makes `dist/`, which runs from any folder of a static host.

## A picture of your own on the fan screens

Put it at `private/screen.jpg` (or `.png`) and start again. Git ignores that folder, but a build contains the picture, so
move it away before you build for others. Without one, the screens show plain rings.

## How true it is

The parts are those of a real PC: Lian Li O11 Dynamic EVO XL, ASUS ROG STRIX B850-F, Ryzen 7 9800X3D, G.Skill Trident Z5,
an MSI RTX 5070 Ti, Samsung 9100 PRO and 990 EVO, a Seagate Exos, an ASUS TUF 1200 W supply, ten Lian Li TL fans and a
Thermalright cooler. Outer sizes come from the makers' pages.

Read from photos, not from a data sheet:

- the 140 mm size of nine of the fans, and with it the 420 mm radiator
- the cooler's model, probably a Frozen Warframe
- where the fans, the card and the hoses sit

Plausible, but not measured: the layers inside the graphics card and the pump, the small parts on the board, the cables
and the way they run, and the small print on the parts. The processor, the disk and the power supply stay whole.

The product names belong to their makers, who have nothing to do with this project. No logo artwork is used.

## Checks

    npm test              no part inside another at 240 moments, hose length, the run without a jump: no browser needed
    npm run look -- DIR   stills of every view into DIR, through headless Chrome

`look` takes `--only=closed,apart`, `--share=0,0.5,1`, `--run=0,4.5,12`, `--portrait`, `--labels` and `--pace` for the
frame rate. `PC_PORT` changes the port.

## Layout

    src/build/     sizes in mm, the list of parts, and the shape of each part
    src/look/      materials, studio light, screens, printed names
    src/motion/    the way each part leaves, and the 20 second run
    src/picture/   glow, smoothing over time, film colours
    src/camera/    views and the free camera
    src/ui/        slider, buttons, names in the air
