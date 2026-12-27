# picture-scale

Keeps a 3D page smooth on a slow graphics card by drawing it with fewer pixels: full
size, then 0.85, 0.72 and 0.6. New Exhibition builds take their scaler from here, not
from an older build.

## Taking it over

1. Copy `src/picture/scale.js` and both files in `tests/` to the same places in the build.
2. In the loop, take the time of a picture from `pictureTime(last, time)`. Give `real` to
   `scale.note(real)` and `seconds` to the clock of the page. A time cut to 100 ms hides
   the slowest cards from the scaler.
3. Set `last` to `null` when the tab is hidden or shown again.
4. Start the loop only when the page is loaded and its first pictures are drawn.

The picture has to offer `setScale(share)`, as `minefield/src/picture/pipeline.js` does.

## How it decides

- **First 4 seconds:** it looks at 30 pictures at a time, or at fewer once 1.2 s have
  passed. A card that is far too slow goes straight to the size it needs.
- **Afterwards:** 90 pictures at a time and one step at a time, with a try at a sharper
  picture after a long calm. This is the behaviour of minefield.
- **Hitches:** the slowest pictures of each look are left out, and most of them have to be
  slow before anything changes, so one hitch never blurs the picture. If a whole slow
  stretch turns out to have been loading, full size comes back at the next look.

## Tests

`npm install`, then `npm test`.
