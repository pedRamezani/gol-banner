# Interface and design

Read this before changing `src/styles`, `src/ui`, one of the HTML pages, or a text on them.

## Design

- **The living cell is the only ornament.** It marks what is chosen, lights up the sliders and underlines the
  open tab. The site name and page titles are drawn in the app's own Light lettering.
- **No frames around groups, and none inside each other.** Whitespace, quiet fills (`--color-sunken`, one shade
  up for `--color-raised`) and one line between the columns do the work. An earlier version had a panel around
  every group and was dropped as cluttered.
- **One solid block of the accent colour per area:** the main action. A chosen option is only raised.
- **The yellow wood is for the pixel board only,** and for the previews of its examples.
- **Colours, sizes and spacing come from `tokens.css`.** Both themes need every colour. `--color-slate` and
  `--color-clam` are the same in both, for what goes with a colour that the user picked.
- **Recursive is the only typeface.** Figures that change use its monospaced form, so nothing moves.
  `font-display: optional` with a preload avoids a jump of the text.
- **Icons are 24 pixels, never another size:** Pixelarticons blur off their grid.

## Layout

- **Nothing moves when something appears.** Warnings and notes keep their room, and the export panel is equally
  high for every format. Hide with `visibility` or empty text, not `hidden`, where that matters.
- **What both pages share keeps its place between them.** In the header, the links stand at the left and the theme
  button at the far right, with the buttons of the page in between. `scrollbar-gutter` keeps room for a scrollbar.
- **A phone (up to 40rem) has a layout of its own.** A script in `index.html` moves the playback controls in the
  page itself, before the first paint, so that focus order and visual order agree. Prefer that to `order` in the styles.
  Everything is tested down to 320 pixels.
- **The banner stays in view while the page scrolls.** `Stage` fits it to the room that is left. Focused controls
  must not end up under it, which `scroll-padding` and the tests take care of.
- Panels are native popovers. `panels.ts` places them, and on phones the styles turn them into sheets.

## Behaviour

- Controls stay native elements, styled. Radio buttons lie invisibly over their labels.
- Screen readers repeat a status that is written again, so compare before you set it. The timeline stays quiet
  during playback.
- The wheel changes a number only if the page was not just being scrolled, see `number-field.ts`.
- Browsers restore form values of an earlier visit, so set every control once at the start.

## Words

Plain British English, short, without jargon: "Space between repeats", not "gap". Comments in the code say why,
not what.

## Checking a change

Look at both themes, at 1280, 375 and 320 pixels, with the page scrolled down, and with each panel open. Then check
Firefox and Safari if you styled a control. Transitions stand still in a window that is off screen, so turn them
off for pictures taken there.
