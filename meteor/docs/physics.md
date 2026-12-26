# Is it right? The strike against sources

Asked by the owner on 2026-12-26: "let's make absolute sure that the meteor strike, the impact, and everything is in terms of physics and accurate in terms of visual representation."

Checked by the lead on 2026-12-26 by opening the sources at the end (two that would not open are marked). Numbers marked "worked out" come from the formulas of Collins, Melosh and Marcus (2005) with ablation added, for a body coming in at 28 degrees.

## What this meteor is

**A piece of iron 2.6 m across, not a stone of 10 m.** A stone that size bursts high up, as over Chelyabinsk in 2013, and never makes a crater. Iron does: a body of 1.3 m and about 9 t made the Kamil crater in Egypt, 45 m wide [2].

| | Was in the plan | Right |
|---|---|---|
| Body | stone, 10 m, 1600 t | iron, 2.6 m, about 72 t at the edge of the air, about 28 t at the ground (worked out) |
| Speed at the ground | 565 m/s | about 3 km/s (worked out 2.9; Kamil 3.5 [2]; Carancas 1.5 to 4 [3]) |
| Energy at the ground | 2.5e11 J, 60 t of TNT | about 1.2e11 J, some 30 t (worked out) |
| Blast in the air | 15 t of TNT | 15 t stays: about half of it |
| Angle | 28 degrees | stays |
| Crater | 56 m wide, 11 m deep, rim 3 m | stays: worked out 54 to 65 m; Kamil 45 m wide, rim 3 m, 10 m from rim to the filled floor [2] |

So the crater, the shock wave and the damage stay as they are. What changes is the body, its last seconds, and the fire.

## The event, step by step

| Step | What sources say | The scene | Change |
|---|---|---|---|
| Light on the way | Brighter than the sun by day; a forester noticed it by "a strange second shadow rotating rapidly about the tree that cast it" [4] | light and turning shadows like that | none |
| Speed on the way | 15 km/s at 20 km up, half of that at 5 km, 3 km/s at the ground; 4 km away one second before the hit (worked out) | 3.4 km away one second before the hit, 3 km/s at the ground; the last second plays at a quarter of the chosen pace | built (2026-12-27): `FINAL_SPEED` 3000, `BRAKING` 4.5, `paceAt` in `src/event/script.js`: it streaks in, slowed only for the eye |
| Breaking up | Sikhote-Alin (iron, 1947) burst about 5.6 km up [5]; the fireball "threw off multicolored sparks as it passed" [4] | one flare 3 s before the hit, about 6 km up with the new speed, nothing comes off | glowing pieces from the flare on, see below |
| Pieces | Drag stops small ones fast: 5 cm glows for 0.3 s more, 20 cm for 1 s, 40 cm for 1.6 s, then they fall dark (worked out). They stay behind, never fly ahead | none | short sparks that fall back along the trail and go out from white over orange to red |
| Late pieces | 40 cm lands about 7 s after the main body and 400 m short of it, at 450 m/s (worked out): here in the sea | none | one or two splashes off the beach, if it costs little |
| Trail | A trail of dust 30 km long stayed for hours [5] | thick smoke band for minutes | none |
| Flash and fireball | Hardly any rock turns to vapour below 15 km/s, "no fireball created due to low impact velocity" for an iron body of 40 m [1]. A witness saw "a large dark-colored cloud, later tinged with red" [4]. At Kamil a little glass formed [2] | white for 0.3 s, then orange fire for 10 s and a crater floor that glows for 40 s | white flash, dark earth, about 3 s of fire deep in the cracks, no glowing crater floor (decided by the owner, below) |
| Thrown earth | Kamil: a closed blanket to 50 m from the rim, three rays to 350 m, blocks up to 4 t, and a gap on the side it came from [2] | blanket and rays to 130 m, all round | two or three rays to about 300 m, thinner on the side of the sea |
| Shock wave | Pressure by distance of a charge on the ground [1] | formula of Kinney and Graham for 15 t; 87, 22 and 14 kPa at 88, 176 and 235 m, against 95, 26 and 16 by [1] for the energy above | none |
| Damage by distance | Most houses gone over 34 kPa, windows to a few kPa (tables of Glasstone and Dolan as quoted in [1]) | heaps over 80 kPa, torn over 32, roofs over 16 | none |
| Cloud height | 76 x W^0.25 m with W in pounds: about 1000 m for 15 t, after some minutes [6]; much earth in it keeps it lower | 520 m after one minute, 580 m after 100 s | none |
| Fires | Not from the heat of the hit: from broken gas pipes, stoves, wiring. About one house in ten has a serious fire at 34 kPa, one in fifty at 14 kPa [7] | none yet | about 8 to 10 burning houses in the ruined middle, 2 further out, some cars; small at first, larger after minutes |
| Embers | Only fires give embers; cold thrown earth does not glow | none yet | embers rise from the fires only |

## Decided by the owner on 2026-12-26: way (b)

"flash, 3 seconds of fire in the cracks, then town fires". So: white flash, dark earth thrown up, about 3 s of fire deep in the cracks, then fires in the town. No ten seconds of orange fire, and no crater floor that glows for 40 s. The question was:

A real one of this size gives a white flash and then dark earth; the fire inside is the part that is beautiful and not true. Three ways: (a) keep the ten seconds of orange fire; **(b) a short glow, about three seconds, only deep in the cracks of the dark
cloud, and after that the fires of the town (the lead's pick)**; (c) only the flash.

## Sources

1. Collins, Melosh, Marcus: Earth Impact Effects Program. Meteoritics & Planetary Science 40, 2005. https://articles.adsabs.harvard.edu/pdf/2005M%26PS...40..817C
2. Folco and others: Kamil Crater (Egypt), ground truth for small-scale meteorite impacts on Earth. Geology, 2011. https://www.media.inaf.it/wp-content/uploads/2011/02/Geology-2011-Di_Martino1.pdf
3. Brown and others: Analysis of a crater-forming meteorite impact in Peru. Journal of Geophysical Research 113, 2008. Kenkmann and others (2009) argue for a much slower hit, 350 to 600 m/s; that paper would not open, only its summary was read.
4. LaPaz: Space Nomads, 1961, with the witnesses of Sikhote-Alin. https://www.gutenberg.org/ebooks/52848
5. Arizona State University on Sikhote-Alin (burst at about 3.5 miles, trail of 20 miles for several hours). https://meteorites.asu.edu/meteorites/sikhote-alin
6. Church: Cloud Rise from High-Explosives Detonations. Sandia SC-RR-68-903, 1969. https://digital.library.unt.edu/ark:/67531/metadc1055670/
7. Office of Technology Assessment: The Effects of Nuclear War, chapter 2, fires. https://www.atomicarchive.com/resources/documents/effects/ota/chapter-2-2-5.html . The book of Glasstone and Dolan behind it would not open in full.
