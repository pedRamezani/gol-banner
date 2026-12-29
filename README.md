# GoL Banner

Type a message and get a working Game of Life machine that prints it, like the ticker on the
[Golly homepage](https://golly.sourceforge.io/). Export it as a GIF, a video, a PNG, or an RLE
pattern that runs in Golly.

Nothing is faked: the banner is a real Life pattern, simulated in the browser.

## How it works

The site explains this with pictures on its own page, `how-it-works.html`. In short:

Each text row is one copy of the same machine. Gliders circulate in a diagonal loop, one slot per
text column; a glider in a slot is a lit pixel. Every turn, a copier sends one copy round again and
turns the other into a lightweight spaceship, which flies left along the tape until an eater absorbs
it.

- Columns are 46 generations, or 23 cells, apart. A message of N columns repeats every 46 × N
  generations.
- Moving the two ends of the loop 23 cells apart makes room for exactly 4 more columns, so loops
  come in lengths of 21, 25, 29 and so on. `src/ticker/plan.ts` picks one that fits and that has a
  frame step close to every speed; the frame delay evens out the rest. The spacing control only stops
  where the loop changes.
- The tape starts full, so frame 0 is already in the loop and the GIF closes without a jump. The
  tests check that every cell is back in place after one turn. The galaxies at the end are the one
  exception: they have period 8, so their pose can jump when the GIF restarts.

| Folder       | Contents                                                         |
| ------------ | ---------------------------------------------------------------- |
| `src/life`   | Bit-packed Life simulation, RLE                                  |
| `src/ticker` | Lettering, bitmaps, the machine parts and how they are assembled |
| `src/render` | Zoomed-out drawing, GIF encoder, MP4 and WebM writers            |
| `src/worker` | Simulation, GIF and video drawing, off the main thread           |
| `src/ui`     | Banner with magnifier, pixel board, player, settings in the URL  |
| `src/styles` | Colours, type sizes and spacing in `tokens.css`, and the styles  |

The two pages, `index.html` and `how-it-works.html`, share their header, footer and `<head>`, which
`site-shell.ts` puts in at build time. Links between them carry the settings after the `#`. The theme
switch is stored in the browser and never in a link.

A first visit starts in other colours than `DEFAULTS` in `src/ui/settings.ts`. Links leave out
everything that has its default value, so changing a default would change banners that people have
already shared.

Videos come from the browser's own encoder (WebCodecs): H.264 in MP4 where it can, VP9 in WebM
otherwise, and no button where it can do neither. They have the same frame times as the GIF, and are
one pixel larger where its size is odd.

## The banner on its own

Add `&view=banner` to a link to get the running banner without the editor, filling the window. The
editor has a link to it and copies an `<iframe>` for other websites. With the background set to
none, the page around the frame shows through, as long as the frame keeps the `color-scheme: light`
of the copied code.

## Development

Needs Node 20.19 or newer.

```sh
npm install
npm run dev
npm run lint && npm run typecheck && npm test
npx playwright install chromium && npm run test:e2e
```

To run the browser tests in a Chromium browser you already have, set `BROWSER_PATH` to its
executable and skip the install.

## CI and deployment

Every push and pull request runs formatting, lint, type check, unit tests and browser tests, then
builds the site and keeps it as the `site` artifact.

Once all of them pass on `main`, the site is published to GitHub Pages at
<https://gol.pedramramezani.de/>. The source under Settings, Pages is **GitHub Actions**, and the
custom domain is set there too. To pause publishing, remove the repository variable `DEPLOY_PAGES`
or give it another value than `true`.

Links to the site only get a preview picture (`public/preview.png`) if the build knows the full
address of the site, as chat apps ignore relative ones. The build step in CI sets it as `SITE_URL`.
Change it there if the site moves, or set it for a build of your own:
`SITE_URL=https://example.com/banner/ npm run build`.

## Credits

The typeface is Recursive (OFL), bundled from Fontsource. Icons are
[Pixelarticons](https://pixelarticons.com/) (MIT), bundled through Iconify at build time.

The machine parts in `src/ticker/machine.ts` and the artwork in `src/ticker/golly.ts` are derived
from `golly-ticker.rle`, which ships with Golly: GollyTicker-Take4 by Brice Due (2005), modified by
Dave Greene (2006), with memory loops from Alan Hensel's Decimal Counter (1994). Golly is licensed
under the GPL; check what that means for these two files before publishing the code.
