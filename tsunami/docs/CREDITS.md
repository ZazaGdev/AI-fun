# Credits

All pictures in `public/textures/` come from [Poly Haven](https://polyhaven.com) and are CC0 (public domain).
Every surface is a 1k set of three files: `_diff` (colour), `_nor` (relief), `_arm` (shade, roughness, metal).

| File | Used for | Author | Source |
|---|---|---|---|
| `coast_sand_01` | dry sand | Rob Tuytel | https://polyhaven.com/a/coast_sand_01 |
| `damp_beach_sand` | wet sand, sea bed | Dimitrios Savva | https://polyhaven.com/a/damp_beach_sand |
| `low_tide_rocks` | reef, rocky shore | Dimitrios Savva | https://polyhaven.com/a/low_tide_rocks |
| `worn_asphalt` | roads | Amal Kumar | https://polyhaven.com/a/worn_asphalt |
| `concrete_pavement` | promenade, footpaths | Charlotte Baglioni | https://polyhaven.com/a/concrete_pavement |
| `plastered_wall` | house walls | Amal Kumar | https://polyhaven.com/a/plastered_wall |
| `concrete_wall_004` | sea wall, slabs, roofs | Dario Barresi, Charlotte Baglioni | https://polyhaven.com/a/concrete_wall_004 |
| `brown_mud_02` | silt, soil | Rob Tuytel | https://polyhaven.com/a/brown_mud_02 |
| `clay_roof_tiles_02` | tile roofs | Amal Kumar | https://polyhaven.com/a/clay_roof_tiles_02 |
| `corrugated_iron_02` | sheet roofs | Jenelle van Heerden, Sergej Majboroda | https://polyhaven.com/a/corrugated_iron_02 |
| `rusty_painted_metal` | railings, shutters, poles | Amal Kumar | https://polyhaven.com/a/rusty_painted_metal |
| `red_brick_plaster_patch_02` | brick walls | Rob Tuytel | https://polyhaven.com/a/red_brick_plaster_patch_02 |
| `weathered_planks` | timber walls, boats, benches | Dario Barresi, Dimitrios Savva | https://polyhaven.com/a/weathered_planks |
| `damaged_plaster` | missing plaster | Amal Kumar | https://polyhaven.com/a/damaged_plaster |
| `kloofendal_48d_partly_cloudy_puresky_2k.hdr` | sky, light | Greg Zaal, Jarod Guest | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky |

The sounds in `src/sound/files/` are cut from 12 recordings on [Freesound](https://freesound.org), all CC0 1.0 (public domain,
http://creativecommons.org/publicdomain/zero/1.0/). The licence was read on the page of each sound on 2026-12-25.

| File | Title | Author | Source |
|---|---|---|---|
| `surf` | Soft ocean waves sounds | kapilkant | https://freesound.org/people/kapilkant/sounds/549334/ |
| `gulls` | Waves and seagulls | JosephSardin | https://freesound.org/people/JosephSardin/sounds/500355/ |
| `sand`, `trickle` | River with small rapids | Bini_trns | https://freesound.org/people/Bini_trns/sounds/394097/ |
| `roar` | NIAGARA WATERS ROARING.mp3 | KevinT1001 | https://freesound.org/people/KevinT1001/sounds/379905/ |
| `breakers`, `slam-big`, `slam-small` | Waves crashing on rocks spray CU storm at sea Irving Nature Park 190929.flac | TRP | https://freesound.org/people/TRP/sounds/574542/ |
| `flood` | SFX_Outdoor_FloodedWaterFlow_UnderBridge | RIFORKA | https://freesound.org/people/RIFORKA/sounds/801042/ |
| `rumble` | Earthquake | TheSpiderWriter | https://freesound.org/people/TheSpiderWriter/sounds/353262/ |
| `rumble` | earth rumble.wav | Reitanna | https://freesound.org/people/Reitanna/sounds/217657/ |
| `wood-long`, `wood-short` | S37-15 Wooden building collapses quickly.wav | craigsmith | https://freesound.org/people/craigsmith/sounds/675900/ |
| `planks` | R29-04-Crashing Collapse of Wood Building.wav | craigsmith | https://freesound.org/people/craigsmith/sounds/487142/ |
| `house` | Building Collapse | craigsmith | https://freesound.org/people/craigsmith/sounds/845932/ |
| `creak` | Wooden Ship Break | Kodack | https://freesound.org/people/Kodack/sounds/257752/ |

The low tone in `rumble` and the thump in the two slams are made by `scripts/sound/loops.py`.

Libraries, installed by `npm install` and not kept in this repo:

| Library | Used for | Licence | Source |
|---|---|---|---|
| three.js 0.188.0 | drawing and computing on the graphics card | MIT | https://github.com/mrdoob/three.js |
| Rapier (`@dimforge/rapier3d-compat` 0.21.0) | rigid bodies | Apache-2.0 | https://github.com/dimforge/rapier.js |
| Vite, Vitest | build, tests | MIT | https://github.com/vitejs/vite, https://github.com/vitest-dev/vitest |
| Playwright | checks and stills in headless Chrome | Apache-2.0 | https://github.com/microsoft/playwright |

Everything else (shapes, water, movement) is made by the code in `src/`.
