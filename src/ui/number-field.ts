/** Wheel movement, in pixels, that counts as one step. A notch of a mouse wheel is about 100. */
const STEP_PIXELS = 50;
/** A line of a wheel that counts in lines. */
const LINE_PIXELS = 25;
/** A page scroll that passes over a field goes on scrolling for as long as it has no longer pause. */
const PASSING_MS = 250;

let lastPageScroll = -Infinity;

/** Let the wheel over a field change its number: up for more, down for less. */
export function scrubByWheel(field: HTMLElement, move: (steps: number) => void): void {
  let distance = 0;
  field.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || event.deltaY === 0) return;
      if (event.timeStamp - lastPageScroll < PASSING_MS) return;
      event.preventDefault();
      event.stopPropagation();
      const pixels = event.deltaMode === 0 ? event.deltaY : event.deltaY * LINE_PIXELS;
      // Turning round starts afresh, or the first steps back would be swallowed.
      if (Math.sign(pixels) !== Math.sign(distance)) distance = 0;
      distance += pixels;
      const steps = Math.trunc(distance / STEP_PIXELS);
      if (steps === 0) return;
      distance -= steps * STEP_PIXELS;
      move(-steps);
    },
    { passive: false },
  );
}

window.addEventListener(
  'wheel',
  (event) => {
    lastPageScroll = event.timeStamp;
  },
  { passive: true },
);

/** Tell the styles how far a slider is, for the part of its track that is lit. */
export function showFill(slider: HTMLInputElement): void {
  const [min, max] = [Number(slider.min), Number(slider.max)];
  const share = max > min ? (slider.valueAsNumber - min) / (max - min) : 0;
  slider.style.setProperty('--fill', share.toFixed(4));
}
