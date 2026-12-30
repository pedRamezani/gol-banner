# GoL Banner

[![The words “GoL Banner” on a tape of spaceships, printed by the machine at their right](docs/images/title.gif)](https://gol.pedramramezani.de/#text=GoL+Banner&tape=70&cells=4dff88&paper=07130c)

[![CI](https://github.com/pedRamezani/gol-banner/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/pedRamezani/gol-banner/actions/workflows/ci.yml)
![TypeScript, strict](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node 20.19 or newer](https://img.shields.io/badge/Node-%E2%89%A5%2020.19-5fa04e)
[![Licence: AGPL 3.0 or later](https://img.shields.io/badge/licence-AGPL--3.0--or--later-0b7148)](LICENSE)

Type a message and get a working Game of Life machine that prints it, like the ticker on the
[Golly homepage](https://golly.sourceforge.io/). **Try it at
[gol.pedramramezani.de](https://gol.pedramramezani.de/).**

Nothing is faked: the banner is a real Life pattern, simulated in the browser. Export it as a GIF, a
video, a PNG, or an RLE pattern that runs in Golly.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-dark.png">
  <img src="docs/images/editor-light.png" alt="The editor: the running banner at the top, playback controls under it, then the message, a board to draw on, and the settings for colours and motion">
</picture>

**Look inside.** The magnifier shows the gliders that carry your message round the machine.

![A round magnifier over the machine, with five gliders in it](docs/images/magnifier.png)

**Draw your own.** Every stone on the board becomes a spaceship on the tape.

![The pixel board with three space invaders made of stones](docs/images/board.png)

**Pick your colours**, from six presets or any two of your own.

![The same banner in pale blue on dark blue](docs/images/blueprint.png)

**On a phone**, everything is within reach of the thumb.

<img src="docs/images/phone.png" width="300" alt="The editor on a phone: banner, message, playback, tabs for the settings, and a bar with Share and Export at the bottom">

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

What the code alone does not tell, such as why the machine is the way it is, is in
[AGENTS.md](AGENTS.md) and the pages it links to. It is written for coding agents, and just as useful
for people.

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
Dave Greene (2006), with memory loops from Alan Hensel's Decimal Counter (1994).

## Licence

GoL Banner is free software under the [GNU Affero General Public License](LICENSE), version 3 or
later. Golly is under the GNU General Public License, version 2 or later, which allows this
combination. The two files derived from it stay under Golly's terms.
