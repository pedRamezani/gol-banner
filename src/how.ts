import { drawDiagram, highlightPart, isPart } from './ui/diagram';
import { byId } from './ui/dom';
import { setIcon } from './ui/icons';
import { eaterSample, gliderSample, Sample, spaceshipSample } from './ui/samples';
import { carrySettings, setUpShell } from './ui/shell';
import { THEME_EVENT } from './ui/theme';

/** Time per generation in the examples. */
const STEP_MS = 90;
/** How far down the window a step is read, as a share of its height. */
const READING_LINE = 0.55;

setUpShell();

// The link here brought the visitor's banner along, and the links back return it.
const carry = (): void => {
  carrySettings(location.hash);
};
window.addEventListener('hashchange', carry);
carry();

const samples = [
  new Sample(byId('sample-glider', HTMLCanvasElement), gliderSample()),
  new Sample(byId('sample-spaceship', HTMLCanvasElement), spaceshipSample()),
  new Sample(byId('sample-eater', HTMLCanvasElement), eaterSample()),
];
const toggle = byId('samples-play', HTMLButtonElement);
let timer = 0;
const setPlaying = (playing: boolean): void => {
  clearInterval(timer);
  timer = playing
    ? window.setInterval(() => {
        for (const sample of samples) sample.step();
      }, STEP_MS)
    : 0;
  setIcon(toggle, playing ? 'pause' : 'play', `${playing ? 'Pause' : 'Play'} the examples`);
};
toggle.addEventListener('click', () => {
  setPlaying(timer === 0);
});
document.addEventListener(THEME_EVENT, () => {
  for (const sample of samples) sample.draw();
});
setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches);

const diagram = byId('diagram', HTMLElement);
drawDiagram(diagram);
const steps = Array.from(byId('steps', HTMLElement).querySelectorAll<HTMLElement>('[data-part]'));
/** The step that was pointed at or focused, until the page scrolls on. */
let chosen: HTMLElement | null = null;

function syncStep(): void {
  const line = window.innerHeight * READING_LINE;
  const distance = (step: HTMLElement): number => {
    const { top, bottom } = step.getBoundingClientRect();
    return Math.max(top - line, line - bottom, 0);
  };
  const nearest = steps.reduce((best, step) => (distance(step) < distance(best) ? step : best));
  const current = chosen ?? nearest;
  for (const step of steps) step.classList.toggle('current', step === current);
  const { part } = current.dataset;
  if (isPart(part)) highlightPart(diagram, part);
}

for (const step of steps) {
  const choose = (): void => {
    chosen = step;
    syncStep();
  };
  step.addEventListener('focusin', choose);
  step.addEventListener('click', choose);
  step.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') choose();
  });
}
window.addEventListener('scroll', () => {
  // Reaching a step by keyboard scrolls the page as well, and must not lose it.
  if (!steps.some((step) => step.contains(document.activeElement))) chosen = null;
  syncStep();
});
window.addEventListener('resize', syncStep);
syncStep();
