# Credits

All pictures in `public/textures/`, but the three of the debris below, come from [Poly Haven](https://polyhaven.com) and are CC0 (public domain).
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
| `qwantani_sunset_puresky_2k.hdr` | sky, light | Greg Zaal, Jarod Guest | https://polyhaven.com/a/qwantani_sunset_puresky |

Own work, made by `node scripts/bake-debris.mjs` (MIT like the rest of the code):

| File | Used for |
|---|---|
| `debris_kind`, `debris_slope`, `debris_height` | the fine rubble on the heaps: what each piece is, its slopes and tone, its height and shade |

Libraries, installed by `npm install` and not kept in this repo:

| Library | Used for | Licence | Source |
|---|---|---|---|
| three.js 0.188.0 | drawing and computing on the graphics card | MIT | https://github.com/mrdoob/three.js |
| Vite, Vitest | build, tests | MIT | https://github.com/vitejs/vite, https://github.com/vitest-dev/vitest |
| Playwright | checks and stills in headless Chrome | Apache-2.0 | https://github.com/microsoft/playwright |

Everything else (shapes, movement) is made by the code in `src/`.
