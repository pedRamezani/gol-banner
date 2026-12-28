import '@fontsource-variable/golos-text';
import { encodeRle } from './life/rle';
import { inkWidth, resizeColumns, type Bitmap } from './ticker/bitmap';
import { LETTERINGS, setText, unsupportedCharacters } from './ticker/font';
import { GOLLY_ARTWORK } from './ticker/golly';
import { PERIOD } from './ticker/machine';
import { planLoop, SPEEDS, usefulGaps, type LoopPlan } from './ticker/plan';
import { CROPS } from './render/raster';
import { Board } from './ui/board';
import { ColorPicker } from './ui/color-picker';
import { byId, download, radios } from './ui/dom';
import { placeIcons, setIcon } from './ui/icons';
import { Player } from './ui/player';
import { decodeSettings, encodeSettings, GAP, startSettings, type Settings } from './ui/settings';
import { Simulation, type Run } from './ui/simulation';
import { Stage } from './ui/stage';

const REBUILD_DELAY_MS = 120;
const UNDO_LIMIT = 100;
const number = new Intl.NumberFormat('en');

const text = byId('text', HTMLInputElement);
const textHelp = byId('text-help', HTMLElement);
const gap = byId('gap', HTMLInputElement);
const tape = byId('tape', HTMLInputElement);
const galaxies = byId('galaxies', HTMLInputElement);
const play = byId('play', HTMLButtonElement);
const seek = byId('seek', HTMLInputElement);
const readout = byId('readout', HTMLOutputElement);
const undo = byId('undo', HTMLButtonElement);
const reset = byId('reset', HTMLButtonElement);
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
const history: Settings[] = [];

placeIcons();
const cellsPicker = new ColorPicker(byId('cells', HTMLElement), 'Cells', (cells) => {
  update({ palette: { ...settings.palette, cells } });
});
const paperPicker = new ColorPicker(byId('paper', HTMLElement), 'Background', (background) => {
  update({ palette: { ...settings.palette, background } });
});

const stage = new Stage(settings);
const player = new Player(!matchMedia('(prefers-reduced-motion: reduce)').matches, showFrame);
const board = new Board(message(settings).bitmap, {
  onStroke: remember,
  onChange: (drawing) => {
    update({ drawing });
  },
});
const simulation = new Simulation({
  onProgress: (next) => {
    run = next;
    player.setProgress(next.frames.length, next.plan);
    seek.max = String(next.plan.frames - 1);
    for (const button of saveButtons) button.disabled = next.frames.length < next.plan.frames;
    showFrame();
  },
  onFail: () => {
    exportStatus.textContent = 'The simulation stopped. Reload the page to start it again.';
  },
});

function printed(from: Settings): Bitmap {
  return from.drawing ?? setText(from.text, from.lettering);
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

function rebuild(): void {
  const { plan, bitmap } = message(settings);
  const { tapeColumns, galaxies: withGalaxies } = settings;
  simulation.start({ bitmap, tapeColumns, galaxies: withGalaxies }, plan);
}

function syncControls(): void {
  board.setBitmap(message(settings).bitmap);
  if (text.value !== settings.text) text.value = settings.text;
  syncGap();
  tape.value = String(settings.tapeColumns);
  galaxies.checked = settings.galaxies;
  cellsPicker.setValue(settings.palette.cells);
  paperPicker.setValue(settings.palette.background);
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
  reset.disabled = settings.drawing === null;
  textHelp.textContent = describeText();
}

/** The slider counts through the spacings that differ, not through columns. */
function syncGap(): void {
  const gaps = usefulGaps(inkWidth(printed(settings)), GAP);
  const chosen = gaps.findIndex((useful) => useful >= settings.gap);
  gap.max = String(gaps.length - 1);
  gap.value = String(chosen);
  gap.setAttribute('aria-valuetext', `At least ${String(gaps[chosen])} columns`);
}

function describeText(): string {
  if (settings.drawing) return 'You are printing your own pixels. Typing replaces them.';
  if (settings.text.trim() === '') return 'Type something to put ships on the tape.';
  const missing = unsupportedCharacters(settings.text);
  if (missing.length > 0) return `No pixels for ${missing.join(' ')} yet, so it prints as “?”.`;
  return `${String(settings.text.length)} of ${String(text.maxLength)} characters`;
}

function remember(): void {
  history.push(settings);
  if (history.length > UNDO_LIMIT) history.shift();
}

function showFrame(): void {
  if (!run) return;
  const { frames } = run;
  // While a paused position is still on its way, the picture stays as it is. Only a
  // different machine shows its latest frame at once.
  if (player.frame < frames.length || !shown || !isSameMachine(run, shown)) {
    stage.show(run, Math.min(player.frame, frames.length - 1));
    shown = run;
  }
  showPosition(run);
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

function showPosition({ plan, frames }: Run): void {
  seek.value = String(player.frame);
  const loop = plan.columns * PERIOD;
  const cells = frames[player.frame]?.length ?? 0;
  readout.textContent =
    frames.length < plan.frames
      ? `Simulating ${number.format(frames.length * plan.step)} of ${number.format(loop)} generations`
      : `Generation ${number.format(player.frame * plan.step)} of ${number.format(loop)}, ${number.format(cells)} cells`;
}

function syncPlay(): void {
  if (player.playing) setIcon(play, 'pause', 'Pause');
  else setIcon(play, 'play', 'Play');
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

byId('controls', HTMLFormElement).addEventListener('submit', (event) => {
  event.preventDefault();
});
text.addEventListener('input', () => {
  if (settings.drawing) remember();
  update({ text: text.value, drawing: null });
});
onChoice('lettering', LETTERINGS, (lettering) => {
  if (settings.drawing) remember();
  update({ lettering, drawing: null });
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
  const chosen = usefulGaps(inkWidth(printed(settings)), GAP)[gap.valueAsNumber];
  if (chosen !== undefined) update({ gap: chosen });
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
  const previous = history.pop();
  if (!previous) return;
  const { text: oldText, lettering, drawing, gap: oldGap } = previous;
  update({ text: oldText, lettering, drawing, gap: oldGap });
});
reset.addEventListener('click', () => {
  remember();
  update({ drawing: null });
});
byId('golly', HTMLButtonElement).addEventListener('click', () => {
  remember();
  update({ drawing: GOLLY_ARTWORK, gap: 4 });
});

play.addEventListener('click', () => {
  player.playing = !player.playing;
  syncPlay();
});
seek.addEventListener('input', () => {
  player.playing = false;
  syncPlay();
  player.seek(seek.valueAsNumber);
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
      saveGif.disabled = false;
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
  update(decodeSettings(location.hash));
});

syncControls();
syncPlay();
stage.setView(settings);
rebuild();
