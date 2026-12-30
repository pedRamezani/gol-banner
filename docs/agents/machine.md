# The Life machine

Read this before changing `src/ticker` or `src/life`. The README explains how the machine works; this
is what breaks when it changes.

- **The coordinates in `machine.ts` are not free.** The parts come from Golly's ticker and fit together
  to the cell and to the generation. Moving one by a cell breaks the machine, often only after
  hundreds of generations. `tests/ticker.test.ts` runs whole loops to catch that.
- **Loops come in lengths of 21, 25, 29 and so on.** `HEAD` can only move in steps that make room for 4
  more columns, and below 21 it would run into `BASE`. Do not promise an exact spacing: the setting is a
  minimum, and `usefulGaps` lists the values that make a difference.
- **The frame step must divide the loop**, or the last frame does not meet the first and the GIF jumps.
- **The frame step must not be a multiple of 23**, half the period of the guns. They would be caught in
  the same one or two poses in every frame and look frozen.
- **A loop may be longer than the shortest that fits**, by up to 16 columns. Some lengths have so few
  divisors that a speed would be far off. This was tuned over all widths: a lower limit makes the three
  speeds uneven again.
- **Frame delays stay between 2 and 8 hundredths of a second.** Browsers slow GIF frames below 2 down
  to 10.
- **Galaxies have period 8** and do not divide every loop, so their pose may jump at the restart. That is
  accepted, and the tests leave them out.
- **Messages end at 32 characters** because longer ones simulate too slowly. The longest tape with the
  longest message takes many seconds already.
- `Field` has a dead border instead of wrapping round. What flies off the field must be eaten before.
