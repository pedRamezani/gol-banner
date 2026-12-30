import {
  bitmapFromRows,
  createBitmap,
  inkWidth,
  resizeColumns,
  shift,
  trimColumns,
  type Bitmap,
  type Point,
} from './ticker/bitmap';
import { EXAMPLES } from './ticker/examples';
import { LETTERINGS, setText, substitutions } from './ticker/font';
import { planLoop, SPEEDS, usefulGaps, type LoopPlan } from './ticker/plan';
import { describeContrast } from './render/color';
import { CROPS } from './render/raster';
import { Board } from './ui/board';
import { ColorPicker } from './ui/color-picker';
import { byId, copyText, radios } from './ui/dom';
import { embedCode } from './ui/embed';
import { Exports } from './ui/exports';
import { setIcon, setIconLabel } from './ui/icons';
import { pixelPicture } from './ui/pixels';
import { scrubByWheel, showFill } from './ui/number-field';
import { loopOf, Player } from './ui/player';
import { isPreset, PRESETS } from './ui/presets';
import { Replay } from './ui/replay';
import {
  decodeSettings,
  DEFAULTS,
  encodeBannerView,
  encodeSettings,
  GAP,
  isBannerView,
  MAX_DRAWING,
  startSettings,
  TAPE,
  type Settings,
} from './ui/settings';
import { carrySettings, setUpShell } from './ui/shell';
import { Simulation, type Run } from './ui/simulation';
import { Solo } from './ui/solo';
import { Stage } from './ui/stage';
import { Tabs } from './ui/tabs';
import { toast } from './ui/toast';

const GLIDER = bitmapFromRows(['.#.', '..#', '###']);
const REBUILD_DELAY_MS = 120;
/** Long enough that dragging through colours does not announce every step. */
const WARNING_DELAY_MS = 400;
const UNDO_LIMIT = 100;
/** Drawings fill their columns, so they need less space between repeats than letters. */
const EXAMPLE_GAP = 4;
const number = new Intl.NumberFormat('en');

const controls = byId('controls', HTMLFormElement);
const text = byId('text', HTMLInputElement);
const textHelp = byId('text-help', HTMLElement);
const gap = byId('gap', HTMLInputElement);
const gapLess = byId('gap-less', HTMLButtonElement);
const gapMore = byId('gap-more', HTMLButtonElement);
const tape = byId('tape', HTMLInputElement);
const tapeNumber = byId('tape-number', HTMLInputElement);
const presetName = byId('preset-name', HTMLElement);
const galaxies = byId('galaxies', HTMLInputElement);
const banner = byId('banner', HTMLCanvasElement);
const play = byId('play', HTMLButtonElement);
const sidePlay = byId('side-play', HTMLButtonElement);
const seek = byId('seek', HTMLInputElement);
const jump = byId('jump', HTMLFormElement);
const jumpTo = byId('jump-to', HTMLInputElement);
const jumpLoop = byId('jump-loop', HTMLElement);
const readout = byId('readout', HTMLOutputElement);
const cellCount = byId('cell-count', HTMLElement);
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
const swap = byId('swap', HTMLButtonElement);
const openBanner = byId('open-banner', HTMLAnchorElement);
const edit = byId('edit', HTMLAnchorElement);
const moreChanged = byId('more-changed', HTMLElement);

let settings = startSettings(location.hash, matchMedia('(max-width: 40rem)').matches);
// Spell out whatever differs from the defaults, so the address shows the same banner anywhere.
if (location.hash === '') window.history.replaceState(null, '', `#${encodeSettings(settings)}`);
let run: Run | null = null;
/** The run whose picture is on the banner. */
let shown: Run | null = null;
let rebuildTimer = 0;
/** Whether `run` still shows older settings. */
let outdated = true;
let warningTimer = 0;
/** The message, if the field had to cut what was typed or pasted into it. */
let shortened: string | null = null;
/** The user's own spacing while an example sets another one. */
let ownGap: number | null = null;
interface Step {
  readonly settings: Settings;
  readonly ownGap: number | null;
}
let history: Step[] = [];
/** Steps taken back, the latest last. Any new edit ends them. */
let undone: Step[] = [];

setUpShell();
const presetButtons = PRESETS.map((preset) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'preset';
  button.ariaLabel = preset.name;
  button.title = preset.name;
  button.style.color = preset.palette.cells;
  button.style.background = preset.palette.background ?? '';
  button.append(pixelPicture(GLIDER));
  button.addEventListener('click', () => {
    update({ palette: preset.palette });
  });
  byId('presets', HTMLElement).append(button);
  return [button, preset] as const;
});
const examplesPanel = byId('examples-panel', HTMLElement);
for (const { name, drawing } of EXAMPLES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'example';
  const sample = document.createElement('span');
  sample.className = 'example-sample';
  sample.append(pixelPicture(drawing));
  button.append(sample, name);
  button.addEventListener('click', () => {
    remember();
    ownGap ??= settings.gap;
    update({ drawing, gap: EXAMPLE_GAP });
    examplesPanel.hidePopover();
  });
  examplesPanel.append(button);
}
const cellsPicker = new ColorPicker(byId('cells', HTMLElement), 'Cells', (cells) => {
  update({ palette: { ...settings.palette, cells } });
});
const pickBackground = (background: string | null): void => {
  update({ palette: { ...settings.palette, background } });
};
const paperPicker = new ColorPicker(
  byId('paper', HTMLElement),
  'Background',
  pickBackground,
  pickBackground,
);

const tabs = new Tabs();
const stage = new Stage(settings);
const solo = new Solo(isBannerView(location.hash), togglePlay);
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
    if (rebuildTimer === 0) outdated = false;
    player.setProgress(next.frames.length, next.plan);
    seek.max = String(loopOf(next.plan) - 1);
    jumpTo.max = seek.max;
    syncDownloads();
    showPosition();
  },
  onFail: () => {
    toast('The simulation stopped. Reload the page to start it again.', true);
  },
});
const downloads = new Exports(simulation, stage.picture, settings);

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
  syncDownloads();
  writeAddress();
}

function writeAddress(): void {
  const address = solo.linked ? encodeBannerView(settings) : encodeSettings(settings);
  window.history.replaceState(null, '', `#${address}`);
  carrySettings(encodeSettings(settings));
}

function scheduleRebuild(): void {
  outdated = true;
  exportStatus.textContent = '';
  clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(rebuild, REBUILD_DELAY_MS);
}

/** Downloads need a finished loop that shows the current settings and is not empty. */
function syncDownloads(): void {
  const finished = run !== null && run.frames.length >= run.plan.frames;
  downloads.sync(settings, isEmpty() ? null : run, finished && !outdated);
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
  openBanner.href = `#${encodeBannerView(settings)}`;
  edit.href = `#${encodeSettings(settings)}`;
  board.setBitmap(message(settings).bitmap);
  if (text.value !== settings.text) text.value = settings.text;
  syncGap();
  tape.value = String(settings.tapeColumns);
  tape.setAttribute('aria-valuetext', `${String(settings.tapeColumns)} columns`);
  showFill(tape);
  // Not while the user types: 4 is on the way to 45.
  if (document.activeElement !== tapeNumber) tapeNumber.value = String(settings.tapeColumns);
  galaxies.checked = settings.galaxies;
  cellsPicker.setValue(settings.palette.cells);
  paperPicker.setValue(settings.palette.background);
  for (const [button, preset] of presetButtons) {
    button.ariaPressed = String(isPreset(preset, settings.palette));
  }
  presetName.textContent =
    PRESETS.find((preset) => isPreset(preset, settings.palette))?.name ?? 'Custom';
  scheduleColorWarning();
  const changed = [
    settings.cellsPerDot !== DEFAULTS.cellsPerDot,
    settings.galaxies !== DEFAULTS.galaxies,
  ].filter(Boolean).length;
  moreChanged.hidden = changed === 0;
  moreChanged.textContent = `${String(changed)} changed`;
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
  swap.disabled = settings.palette.background === null;
  undo.disabled = history.length === 0;
  redo.disabled = undone.length === 0;
  clear.disabled = isEmpty();
  for (const [button, by] of moves) button.disabled = moved(by) === null;
  reset.hidden = settings.drawing === null;
  controls.classList.toggle('custom-pixels', settings.drawing !== null);
  syncTextHelp();
}

function syncTextHelp(): void {
  const [note, isWarning] = describeText();
  textHelp.classList.toggle('warning', isWarning);
  textHelp.textContent = note;
}

function scheduleColorWarning(): void {
  clearTimeout(warningTimer);
  warningTimer = window.setTimeout(() => {
    const warning = describeContrast(settings.palette);
    // Screen readers may repeat a status that is written again, even with the same text.
    if (colorWarning.textContent !== warning) colorWarning.textContent = warning;
  }, WARNING_DELAY_MS);
}

/** The spacings that lead to different loops, and which of them is set. */
function gapChoices(): { gaps: number[]; chosen: number } {
  const gaps = usefulGaps(inkWidth(printed(settings)), GAP);
  return { gaps, chosen: gaps.findIndex((useful) => useful >= settings.gap) };
}

function syncGap(): void {
  const { gaps, chosen } = gapChoices();
  gap.value = String(gaps[chosen]);
  gap.setAttribute('aria-valuetext', `At least ${gap.value} columns`);
  gapLess.disabled = chosen === 0;
  gapMore.disabled = chosen === gaps.length - 1;
}

/** The line under the message, and whether it is a warning. */
function describeText(): [note: string, isWarning: boolean] {
  if (settings.drawing) {
    return isEmpty()
      ? ['The board is empty. Place a stone or type a message.', true]
      : ['Your own pixels replace the message.', false];
  }
  if (isEmpty()) return ['Type something to put ships on the tape.', true];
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
  return notes.length > 0 ? [notes.join(' '), true] : [counter, false];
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
  showFill(seek);
  // Screen readers may read out every change of the slider in focus and of the readout. So
  // the slider only follows playback while it is elsewhere, and the readout stays quiet
  // where it would interrupt or repeat what the slider says.
  if (!player.playing || !focused) seek.setAttribute('aria-valuetext', position);
  readout.ariaLive = player.playing || simulating || focused ? 'off' : 'polite';
  const at = String(player.generation);
  // The user may be typing in the field, or about to.
  if (document.activeElement !== jumpTo && jumpTo.value !== at) jumpTo.value = at;
  const share = Math.floor((frames.length / plan.frames) * 100);
  jumpLoop.textContent = simulating ? `${String(share)}% ready` : `of ${loop}`;
  cellCount.textContent = `${number.format(cells)} living cells in this generation.`;
  readout.textContent = simulating
    ? `Simulating ${number.format(frames.length * plan.step)} of ${loop} generations`
    : `${position}, ${number.format(cells)} cells`;
}

function syncPlay(): void {
  const [icon, label] = player.playing
    ? (['pause', 'Pause'] as const)
    : (['play', 'Play'] as const);
  setIconLabel(play, icon, label);
  setIcon(sidePlay, icon, label);
  solo.setPlaying(player.playing);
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
function setGap(chosen: number | undefined): void {
  if (chosen === undefined) return;
  // Undo does not cover the spacing, so this one holds for the earlier steps too.
  ownGap = null;
  const respace = (step: Step): Step => ({
    settings: { ...step.settings, gap: chosen },
    ownGap: null,
  });
  history = history.map(respace);
  undone = undone.map(respace);
  update({ gap: chosen });
}
/** Go to the next spacing that makes a difference. Those in between lead to the same loop. */
function stepGap(steps: number): void {
  const { gaps, chosen } = gapChoices();
  setGap(gaps[Math.min(gaps.length - 1, Math.max(0, chosen + steps))]);
}
for (const [button, step] of [
  [gapLess, -1],
  [gapMore, 1],
] as const) {
  button.addEventListener('click', () => {
    stepGap(step);
    // A button that gets disabled loses the focus.
    if (button.disabled) gap.focus();
  });
}
gap.addEventListener('change', () => {
  const { gaps } = gapChoices();
  const typed = gap.valueAsNumber;
  setGap(Number.isNaN(typed) ? undefined : (gaps.find((useful) => useful >= typed) ?? gaps.at(-1)));
  syncGap();
});
gap.addEventListener('keydown', (event) => {
  const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
  if (step === undefined) return;
  event.preventDefault();
  stepGap(step);
});
scrubByWheel(gap, stepGap);
tape.addEventListener('input', () => {
  update({ tapeColumns: tape.valueAsNumber });
});
function setTape(columns: number): void {
  if (Number.isNaN(columns)) return;
  update({ tapeColumns: Math.min(TAPE.max, Math.max(TAPE.min, Math.round(columns))) });
}
tapeNumber.addEventListener('input', () => {
  if (tapeNumber.validity.valid) setTape(tapeNumber.valueAsNumber);
});
tapeNumber.addEventListener('change', () => {
  setTape(tapeNumber.valueAsNumber);
  tapeNumber.value = String(settings.tapeColumns);
});
scrubByWheel(tapeNumber, (steps) => {
  setTape(settings.tapeColumns + steps * Number(tape.step));
  tapeNumber.value = String(settings.tapeColumns);
});
galaxies.addEventListener('change', () => {
  update({ galaxies: galaxies.checked });
});
swap.addEventListener('click', () => {
  const { cells, background } = settings.palette;
  if (background === null) return;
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
  if (solo.active) {
    // Neither ours nor the browser's undo may change a banner whose editor is out of sight.
    event.preventDefault();
    return;
  }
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
  // This button is gone now, and Undo takes it back.
  tabs.open('message');
  undo.focus();
});
play.addEventListener('click', togglePlay);
sidePlay.addEventListener('click', togglePlay);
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
jumpTo.addEventListener('focus', () => {
  jumpTo.select();
});
jumpTo.addEventListener('blur', () => {
  jumpTo.value = String(player.generation);
});
scrubByWheel(jumpTo, (steps) => {
  pause();
  player.seek(player.generation + steps);
  jumpTo.value = String(player.generation);
});

const shareStatus = byId('share-status', HTMLElement);
const copyLink = byId('copy-link', HTMLButtonElement);
copyLink.addEventListener('click', () => {
  copyText(copyLink, () => location.href, 'Copy link', shareStatus);
});
const copyEmbed = byId('copy-embed', HTMLButtonElement);
copyEmbed.addEventListener('click', () => {
  const url = new URL(`#${encodeBannerView(settings)}`, location.href).href;
  const title = settings.drawing ? 'Game of Life banner' : `Game of Life banner: ${settings.text}`;
  copyText(
    copyEmbed,
    () => embedCode(url, title, stage.picture),
    'Copy embed code',
    shareStatus,
    'code',
  );
});
const keys = byId('keys', HTMLDialogElement);
byId('show-keys', HTMLButtonElement).addEventListener('click', () => {
  keys.showModal();
});
keys.addEventListener('click', (event) => {
  // The dialog itself is only hit around its content.
  if (event.target === keys) keys.close();
});
window.addEventListener('hashchange', () => {
  solo.linked = isBannerView(location.hash);
  const next = decodeSettings(location.hash);
  // The same banner with or without the editor runs on, and keeps its undo steps.
  if (encodeSettings(next) === encodeSettings(settings)) {
    writeAddress();
    return;
  }
  ownGap = null;
  undone = [];
  update(next);
});

carrySettings(encodeSettings(settings));
syncControls();
syncPlay();
stage.setView(settings);
rebuild();
