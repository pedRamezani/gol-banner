import '@fontsource-variable/golos-text';
import { encodeRle } from './life/rle';
import {
  createBitmap,
  inkWidth,
  resizeColumns,
  shift,
  trimColumns,
  type Bitmap,
  type Point,
} from './ticker/bitmap';
import { LETTERINGS, setText, substitutions } from './ticker/font';
import { GOLLY_ARTWORK } from './ticker/golly';
import { PERIOD } from './ticker/machine';
import { planLoop, SPEEDS, usefulGaps, type LoopPlan } from './ticker/plan';
import { describeContrast } from './render/color';
import { CROPS } from './render/raster';
import { Board } from './ui/board';
import { ColorPicker } from './ui/color-picker';
import { byId, download, radios } from './ui/dom';
import { placeIcons, setIcon } from './ui/icons';
import { loopOf, Player } from './ui/player';
import { Replay } from './ui/replay';
import {
  decodeSettings,
  encodeSettings,
  GAP,
  MAX_DRAWING,
  startSettings,
  type Settings,
} from './ui/settings';
import { Simulation, type Run } from './ui/simulation';
import { Stage } from './ui/stage';

const REBUILD_DELAY_MS = 120;
/** Long enough that dragging through colours does not announce every step. */
const WARNING_DELAY_MS = 400;
const UNDO_LIMIT = 100;
const number = new Intl.NumberFormat('en');

const controls = byId('controls', HTMLFormElement);
const text = byId('text', HTMLInputElement);
const textHelp = byId('text-help', HTMLElement);
const gap = byId('gap', HTMLInputElement);
const gapValue = byId('gap-value', HTMLElement);
const tape = byId('tape', HTMLInputElement);
const tapeValue = byId('tape-value', HTMLElement);
const galaxies = byId('galaxies', HTMLInputElement);
const banner = byId('banner', HTMLCanvasElement);
const play = byId('play', HTMLButtonElement);
const seek = byId('seek', HTMLInputElement);
const jump = byId('jump', HTMLFormElement);
const jumpTo = byId('jump-to', HTMLInputElement);
const readout = byId('readout', HTMLOutputElement);
const undo = byId('undo', HTMLButtonElement);
const redo = byId('redo', HTMLButtonElement);
const clear = byId('clear', HTMLButtonElement);
const moves: readonly (readonly [HTMLButtonElement, Point])[] = [
  [byId('move-left', HTMLButtonElement), { column: -1, row: 0 }],
  [byId('move-up', HTMLButtonElement), { column: 0, row: -1 }],
  [byId('move-down', HTMLButtonElement), { column: 0, row: 1 }],
  [byId('move-right', HTMLButtonElement), { column: 1, row: 0 }],
];
const reset = byId('reset', HTMLButtonElement);
const colorWarning = byId('color-warning', HTMLElement);
const exportStatus = byId('export-status', HTMLElement);
const saveButtons = ['save-gif', 'save-png', 'save-rle'].map((id) => byId(id, HTMLButtonElement));
const [saveGif, savePng, saveRle] = saveButtons;

let settings = startSettings(location.hash, matchMedia('(max-width: 40rem)').matches);
// Spell out whatever differs from the defaults, so the address shows the same banner anywhere.
if (location.hash === '') window.history.replaceState(null, '', `#${encodeSettings(settings)}`);
let run: Run | null = null;
/** The run whose picture is on the banner. */
let shown: Run | null = null;
let rebuildTimer = 0;
let warningTimer = 0;
/** The message, if the field had to cut what was typed or pasted into it. */
let shortened: string | null = null;
/** The user's own spacing while Golly's banner sets another one. */
let ownGap: number | null = null;
interface Step {
  readonly settings: Settings;
  readonly ownGap: number | null;
}
let history: Step[] = [];
/** Steps taken back, the latest last. Any new edit ends them. */
let undone: Step[] = [];

placeIcons();
const cellsPicker = new ColorPicker(byId('cells', HTMLElement), 'Cells', (cells) => {
  update({ palette: { ...settings.palette, cells } });
});
const paperPicker = new ColorPicker(byId('paper', HTMLElement), 'Background', (background) => {
  update({ palette: { ...settings.palette, background } });
});

const stage = new Stage(settings);
const player = new Player(!matchMedia('(prefers-reduced-motion: reduce)').matches, showPosition);
const replay = new Replay();
const board = new Board(message(settings).bitmap, {
  onStroke: remember,
  onChange: (drawing) => {
    // Dark columns on the right would count towards the widest drawing a link can hold.
    update({ drawing: trimColumns(drawing) });
  },
});
const simulation = new Simulation({
  onProgress: (next) => {
    run = next;
    player.setProgress(next.frames.length, next.plan);
    seek.max = String(loopOf(next.plan) - 1);
    jumpTo.max = seek.max;
    syncDownloads();
    showPosition();
  },
  onFail: () => {
    exportStatus.textContent = 'The simulation stopped. Reload the page to start it again.';
  },
});

/** What the settings print, before it is fitted to a loop. */
function printed(from: Settings): Bitmap {
  return from.drawing ?? setText(from.text, from.lettering);
}

/** The printed pixels moved by one square. Null where a stone would leave the board. */
function moved(by: Point): Bitmap | null {
  const drawing = shift(printed(settings), by);
  return drawing && drawing.columns <= MAX_DRAWING.columns ? drawing : null;
}

function isEmpty(): boolean {
  return inkWidth(printed(settings)) === 0;
}

/** What the settings print: the loop that fits, and the pixels on it. */
function message(from: Settings): { plan: LoopPlan; bitmap: Bitmap } {
  const source = printed(from);
  const plan = planLoop(inkWidth(source) + from.gap, from.speed);
  return { plan, bitmap: resizeColumns(source, plan.columns) };
}

function update(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch };
  syncControls();
  stage.setView(settings);
  const simulated = ['text', 'lettering', 'gap', 'drawing', 'tapeColumns', 'galaxies', 'speed'];
  if (Object.keys(patch).some((key) => simulated.includes(key))) scheduleRebuild();
  window.history.replaceState(null, '', `#${encodeSettings(settings)}`);
}

function scheduleRebuild(): void {
  for (const button of saveButtons) button.disabled = true;
  exportStatus.textContent = '';
  clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(rebuild, REBUILD_DELAY_MS);
}

/** Downloads need a finished loop that shows the current settings and is not empty. */
function syncDownloads(): void {
  const finished = run !== null && run.frames.length >= run.plan.frames;
  const ready = finished && rebuildTimer === 0 && !isEmpty();
  for (const button of saveButtons) button.disabled = !ready;
}

function rebuild(): void {
  rebuildTimer = 0;
  if (isEmpty()) {
    exportStatus.textContent = 'Nothing to download yet. Type a message or place a stone.';
  }
  const { plan, bitmap } = message(settings);
  const { tapeColumns, galaxies: withGalaxies } = settings;
  simulation.start({ bitmap, tapeColumns, galaxies: withGalaxies }, plan);
}

function syncControls(): void {
  board.setBitmap(message(settings).bitmap);
  if (text.value !== settings.text) text.value = settings.text;
  syncGap();
  tape.value = String(settings.tapeColumns);
  tapeValue.textContent = `${String(settings.tapeColumns)} columns`;
  tape.setAttribute('aria-valuetext', tapeValue.textContent);
  galaxies.checked = settings.galaxies;
  cellsPicker.setValue(settings.palette.cells);
  paperPicker.setValue(settings.palette.background);
  scheduleColorWarning();
  const chosen: Readonly<Record<string, string>> = {
    lettering: settings.lettering,
    crop: settings.crop,
    speed: settings.speed,
    zoom: String(settings.cellsPerDot),
    scale: String(settings.scale),
  };
  for (const [name, value] of Object.entries(chosen)) {
    for (const radio of radios(name)) radio.checked = radio.value === value;
  }
  undo.disabled = history.length === 0;
  redo.disabled = undone.length === 0;
  clear.disabled = isEmpty();
  for (const [button, by] of moves) button.disabled = moved(by) === null;
  reset.disabled = settings.drawing === null;
  controls.classList.toggle('custom-pixels', settings.drawing !== null);
  syncTextHelp();
}

function syncTextHelp(): void {
  const full = settings.text.length >= text.maxLength;
  textHelp.classList.toggle('full', full && settings.drawing === null);
  textHelp.textContent = describeText();
}

function scheduleColorWarning(): void {
  clearTimeout(warningTimer);
  warningTimer = window.setTimeout(() => {
    const warning = describeContrast(settings.palette);
    // Screen readers may repeat a status that is written again, even with the same text.
    if (colorWarning.textContent !== warning) colorWarning.textContent = warning;
  }, WARNING_DELAY_MS);
}

/** The slider counts through the spacings that differ, not through columns. */
function syncGap(): void {
  const gaps = usefulGaps(inkWidth(printed(settings)), GAP);
  const chosen = gaps.findIndex((useful) => useful >= settings.gap);
  gap.max = String(gaps.length - 1);
  gap.value = String(chosen);
  gap.setAttribute('aria-valuetext', `At least ${String(gaps[chosen])} columns`);
  gapValue.textContent = `${String(gaps[chosen])}+ columns`;
}

function describeText(): string {
  if (settings.drawing && isEmpty()) {
    return 'The board is empty. Place a stone or type a message.';
  }
  if (settings.drawing)
    return 'Printing your own pixels. Typing or changing the lettering replaces them.';
  if (isEmpty()) return 'Type something to put ships on the tape.';
  const { length } = settings.text;
  const counter = `${String(length)} of ${String(text.maxLength)} characters`;
  const notes: string[] = [];
  if (settings.text === shortened) {
    notes.push(`Shortened to ${String(length)} characters, as longer texts simulate too slowly.`);
  } else if (length >= text.maxLength) {
    notes.push(`${counter}.`);
  }
  const replaced = [...substitutions(settings.text)];
  const missing = replaced.filter(([, output]) => /^\?+$/.test(output)).map(([char]) => char);
  const changed = replaced.filter(([char]) => !missing.includes(char));
  if (changed.length > 0) {
    const from = changed.map(([char]) => char).join(' ');
    const to = changed.map(([, output]) => output).join(' ');
    notes.push(`${from} ${changed.length > 1 ? 'print' : 'prints'} as ${to}.`);
  }
  if (missing.length > 0) {
    const print = missing.length > 1 ? 'they print' : 'it prints';
    notes.push(`No pixels for ${missing.join(' ')} yet, so ${print} as “?”.`);
  }
  return notes.length > 0 ? notes.join(' ') : counter;
}

function remember(): void {
  history.push({ settings, ownGap });
  if (history.length > UNDO_LIMIT) history.shift();
  undone = [];
}

/** Go to the latest step of one list, and leave the current state on the other. */
function travel(from: Step[], to: Step[]): void {
  // A stroke would go on with the pixels it started from.
  if (board.busy) return;
  const step = from.pop();
  if (!step) return;
  to.push({ settings, ownGap });
  const { text: oldText, lettering, drawing, gap: oldGap } = step.settings;
  ownGap = step.ownGap;
  update({ text: oldText, lettering, drawing, gap: oldGap });
}

/** Drop the pixels from the board, and the spacing that came with them. */
function printLettering(patch: Partial<Settings> = {}): void {
  if (settings.drawing) remember();
  undone = [];
  const restored = ownGap ?? settings.gap;
  ownGap = null;
  update({ gap: restored, ...patch, drawing: null });
}

function showPosition(): void {
  if (!run) return;
  const { frames } = run;
  const cells = replay.cellsAt(run, player.generation);
  // While a paused position is still on its way, the picture stays as it is. Only a
  // different machine shows its latest frame at once.
  const picture = cells ?? (shown && isSameMachine(run, shown) ? undefined : frames.at(-1));
  if (picture) {
    stage.show(run, picture);
    shown = run;
  }
  syncPosition(run, cells?.length ?? 0);
}

function isSameMachine(a: Run, b: Run): boolean {
  if (a === b) return true;
  const [start, other] = [a.frames[0], b.frames[0]];
  return (
    a.field.width === b.field.width &&
    start?.length === other?.length &&
    start?.every((cell, i) => cell === other?.[i]) === true
  );
}

function syncPosition({ plan, frames }: Run, cells: number): void {
  const loop = number.format(loopOf(plan));
  const position = `Generation ${number.format(player.generation)} of ${loop}`;
  const simulating = frames.length < plan.frames;
  const focused = document.activeElement === seek;
  seek.value = String(player.generation);
  // Screen readers may read out every change of the slider in focus and of the readout. So
  // the slider only follows playback while it is elsewhere, and the readout stays quiet
  // where it would interrupt or repeat what the slider says.
  if (!player.playing || !focused) seek.setAttribute('aria-valuetext', position);
  readout.ariaLive = player.playing || simulating || focused ? 'off' : 'polite';
  readout.textContent = simulating
    ? `Simulating ${number.format(frames.length * plan.step)} of ${loop} generations`
    : `${position}, ${number.format(cells)} cells`;
}

function syncPlay(): void {
  if (player.playing) setIcon(play, 'pause', 'Pause');
  else setIcon(play, 'play', 'Play');
}

function togglePlay(): void {
  player.playing = !player.playing;
  syncPlay();
  showPosition();
}

function pause(): void {
  player.playing = false;
  syncPlay();
}

function stepBy(generations: number): void {
  pause();
  player.stepBy(generations);
}

function filename(extension: string): string {
  const slug = settings.text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${settings.drawing || slug === '' ? 'gol-banner' : slug}.${extension}`;
}

/** Wire a radio group to the setting it controls. */
function onChoice<T>(name: string, options: readonly T[], apply: (value: T) => void): void {
  for (const radio of radios(name)) {
    radio.addEventListener('change', () => {
      const option = options.find((candidate) => String(candidate) === radio.value);
      if (option !== undefined) apply(option);
    });
  }
}

controls.addEventListener('submit', (event) => {
  event.preventDefault();
});
// The browser cuts at `maxlength` without a word, and fires no `input` if nothing is left.
let overflows = false;
text.addEventListener('beforeinput', (event) => {
  const added = event.data ?? event.dataTransfer?.getData('text/plain') ?? '';
  const replaced = (text.selectionEnd ?? 0) - (text.selectionStart ?? 0);
  overflows = text.value.length - replaced + added.trimEnd().length > text.maxLength;
  if (!overflows) return;
  shortened = text.value;
  syncTextHelp();
});
text.addEventListener('input', () => {
  shortened = overflows ? text.value : null;
  overflows = false;
  printLettering({ text: text.value });
});
onChoice('lettering', LETTERINGS, (lettering) => {
  printLettering({ lettering });
});
onChoice('crop', CROPS, (crop) => {
  update({ crop });
});
onChoice('speed', SPEEDS, (speed) => {
  update({ speed });
});
onChoice('zoom', [8, 4, 2], (cellsPerDot) => {
  update({ cellsPerDot });
});
onChoice('scale', [1, 2, 3], (scale) => {
  update({ scale });
});
gap.addEventListener('input', () => {
  // Undo does not cover the slider, so its spacing holds for the earlier steps too.
  const chosen = usefulGaps(inkWidth(printed(settings)), GAP)[gap.valueAsNumber];
  if (chosen === undefined) return;
  ownGap = null;
  const respace = (step: Step): Step => ({
    settings: { ...step.settings, gap: chosen },
    ownGap: null,
  });
  history = history.map(respace);
  undone = undone.map(respace);
  update({ gap: chosen });
});
tape.addEventListener('input', () => {
  update({ tapeColumns: tape.valueAsNumber });
});
galaxies.addEventListener('change', () => {
  update({ galaxies: galaxies.checked });
});
byId('swap', HTMLButtonElement).addEventListener('click', () => {
  const { cells, background } = settings.palette;
  update({ palette: { cells: background, background: cells } });
});
undo.addEventListener('click', () => {
  travel(history, undone);
});
redo.addEventListener('click', () => {
  travel(undone, history);
});
clear.addEventListener('click', () => {
  if (board.busy) return;
  remember();
  update({ drawing: createBitmap(1, printed(settings).rows) });
});
for (const [button, by] of moves) {
  button.addEventListener('click', () => {
    const drawing = moved(by);
    if (board.busy || !drawing) return;
    remember();
    update({ drawing });
  });
}
document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  const isRedo = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey);
  if (!(event.metaKey || event.ctrlKey) || event.altKey || (key !== 'z' && !isRedo)) return;
  // Text fields have their own undo.
  if (
    event.target instanceof HTMLInputElement &&
    event.target.matches('[type="text"], [type="number"]')
  )
    return;
  if (history.length + undone.length === 0) return;
  // The browser would undo typing in the message from here, and that replaces the pixels.
  event.preventDefault();
  if (isRedo) travel(undone, history);
  else travel(history, undone);
});
reset.addEventListener('click', () => {
  printLettering();
});
byId('golly', HTMLButtonElement).addEventListener('click', () => {
  remember();
  ownGap ??= settings.gap;
  update({ drawing: GOLLY_ARTWORK, gap: 4 });
});

play.addEventListener('click', togglePlay);
banner.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === ' ') {
    // Also for a key held down, which would scroll the page.
    event.preventDefault();
    if (!event.repeat) togglePlay();
  }
  if (event.key === ',') stepBy(-1);
  if (event.key === '.') stepBy(1);
});
// A drag covers many generations, so it goes from frame to frame, which needs no simulation.
let dragging = false;
seek.addEventListener('pointerdown', () => {
  dragging = true;
});
for (const type of ['change', 'keydown'] as const) {
  seek.addEventListener(type, () => {
    dragging = false;
  });
}
seek.addEventListener('input', () => {
  pause();
  const step = dragging && run ? run.plan.step : 1;
  const last = run ? loopOf(run.plan) - step : 0;
  player.seek(Math.min(Math.round(seek.valueAsNumber / step) * step, last));
});
for (const [id, generations] of [
  ['step-back', -1],
  ['step-forward', 1],
] as const) {
  byId(id, HTMLButtonElement).addEventListener('click', () => {
    stepBy(generations);
  });
}
jump.addEventListener('submit', (event) => {
  event.preventDefault();
  pause();
  player.seek(jumpTo.valueAsNumber);
});

saveGif?.addEventListener('click', () => {
  if (!run) return;
  saveGif.disabled = true;
  exportStatus.textContent = 'Drawing the GIF';
  const { crop, cellsPerDot, scale, palette } = settings;
  const name = filename('gif');
  simulation
    .gif({ crop, cellsPerDot, scale, palette, delay: run.plan.delay })
    .then((data) => {
      download(data, 'image/gif', name);
      exportStatus.textContent = `Saved ${name}, ${number.format(Math.ceil(data.length / 1024))} KB`;
      syncDownloads();
    })
    .catch((error: unknown) => {
      // A newer run re-enables the button itself once it is ready.
      exportStatus.textContent = error instanceof Error ? error.message : 'The GIF failed';
    });
});
savePng?.addEventListener('click', () => {
  const { width, height } = stage.picture;
  const canvas = document.createElement('canvas');
  canvas.width = width * settings.scale;
  canvas.height = height * settings.scale;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.imageSmoothingEnabled = false;
  context.drawImage(stage.picture, 0, 0, canvas.width, canvas.height);
  canvas.toBlob((blob) => {
    if (blob) download(blob, 'image/png', filename('png'));
  });
});
saveRle?.addEventListener('click', () => {
  const start = run?.frames[0];
  if (!run || !start) return;
  const rle = encodeRle(start, run.field.width, run.field.height, [
    settings.drawing
      ? 'Ticker made with GoL Banner'
      : `Ticker made with GoL Banner: ${settings.text}`,
    `The tape repeats every ${String(run.plan.columns * PERIOD)} generations.`,
    'Based on GollyTicker-Take4 by Brice Due (2005), modified by Dave Greene (2006).',
    'Memory loops from the Decimal Counter by Alan Hensel (1994).',
  ]);
  download(rle, 'text/plain', filename('rle'));
});

const copyLink = byId('copy-link', HTMLButtonElement);
copyLink.addEventListener('click', () => {
  const report = (icon: 'check' | 'copy', label: string): void => {
    setIcon(copyLink, icon, label);
    setTimeout(() => {
      setIcon(copyLink, 'copy', 'Copy link');
    }, 1600);
  };
  navigator.clipboard.writeText(location.href).then(
    () => {
      report('check', 'Copied');
    },
    () => {
      report('copy', 'Copy failed');
    },
  );
});
window.addEventListener('hashchange', () => {
  ownGap = null;
  undone = [];
  update(decodeSettings(location.hash));
});

syncControls();
syncPlay();
stage.setView(settings);
rebuild();
