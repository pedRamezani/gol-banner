import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Locator, type Page } from '@playwright/test';
import { getPixel, type Bitmap } from '../src/ticker/bitmap';
import { decodeSettings, type Settings } from '../src/ui/settings';

async function ready(page: Page): Promise<void> {
  await expect(page.locator('#download')).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator('#readout')).toContainText('Generation');
}

/** Open the panel of a button in the header or the toolbar, if it is not open yet. */
async function openPanel(page: Page, name: 'export' | 'share' | 'magnifier'): Promise<void> {
  const panel = page.locator(`#${name}-panel`);
  if (await panel.isHidden()) await page.locator(`#${name}`).click();
  await expect(panel).toBeVisible();
}

async function save(page: Page, format: 'GIF' | 'Video' | 'PNG' | 'RLE'): Promise<Download> {
  await openPanel(page, 'export');
  await page.getByRole('radio', { name: format, exact: true }).check();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download').click(),
  ]);
  return download;
}

async function loadExample(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Examples' }).click();
  await page.getByRole('button', { name }).click();
  await expect(page.locator('#examples-panel')).toBeHidden();
}

/** A phone shows one group of settings at a time. Wider windows show them all, without tabs. */
async function openTab(page: Page, name: 'Message' | 'Look' | 'Motion'): Promise<void> {
  const tab = page.getByRole('tab', { name });
  if (await tab.isVisible()) await tab.click();
}

async function contents(download: Download): Promise<Buffer> {
  return readFile(await download.path());
}

function linked(page: Page): Settings {
  return decodeSettings(new URL(page.url()).hash);
}

/** The drawing in the link, or null while the page prints the text. */
function drawing(page: Page): Bitmap | null {
  return linked(page).drawing;
}

async function boardBox(page: Page): Promise<Record<'x' | 'y' | 'width' | 'height', number>> {
  const board = page.locator('#board');
  await board.scrollIntoViewIfNeeded();
  const box = await board.boundingBox();
  if (!box) throw new Error('The board is not on the page');
  return box;
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

test('prints a message and saves it as GIF, PNG and RLE', async ({ page }) => {
  // The real clipboard belongs to whoever runs the tests.
  await page.addInitScript(() => {
    navigator.clipboard.writeText = (text) => {
      document.documentElement.dataset.copied = text;
      return Promise.resolve();
    };
  });
  await page.goto('/');
  await ready(page);
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Hi Bob');
  await expect(page.locator('#download')).toBeDisabled();
  await ready(page);

  const gif = await save(page, 'GIF');
  expect(gif.suggestedFilename()).toBe('hi-bob.gif');
  expect((await contents(gif)).subarray(0, 6).toString()).toBe('GIF89a');
  await expect(page.locator('#export-status')).toContainText('Saved hi-bob.gif');
  const png = await save(page, 'PNG');
  expect((await contents(png)).subarray(1, 4).toString()).toBe('PNG');
  const rle = await save(page, 'RLE');
  await expect(page.locator('#scale-field')).toBeHidden();
  const pattern = (await contents(rle)).toString();
  expect(pattern).toContain('rule = B3/S23');
  await page.getByRole('button', { name: 'Copy RLE' }).click();
  await expect(page.locator('#copy-rle')).toHaveText('Copied');
  await expect(page.locator('#export-status')).toHaveText('Copied');
  await expect(page.locator('html')).toHaveAttribute('data-copied', pattern);
  await expect(page.locator('#copy-rle')).toHaveText('Copy RLE');
});

test('saves a video of the size and duration it announces', async ({ page }) => {
  // One pixel per dot gives an odd size, which videos round up.
  await page.goto('/#text=Hi&crop=machine&scale=1');
  await ready(page);
  const possible = await page.evaluate(() => 'VideoEncoder' in window);
  test.skip(!possible, 'This browser cannot encode videos');
  await openPanel(page, 'export');
  await page.getByRole('radio', { name: 'Video', exact: true }).check();
  const size = await page.locator('#export-size').innerText();
  const [width = 0, height = 0, seconds = 0] = Array.from(size.matchAll(/[\d.]+/g), Number);
  const download = await save(page, 'Video');
  await expect(page.locator('#export-status')).toContainText(/Saved hi\.(mp4|webm)/);
  await expect(page.locator('#download')).toHaveText('Download video');
  const type = download.suggestedFilename().endsWith('mp4') ? 'mp4' : 'webm';
  const url = `data:video/${type};base64,${(await contents(download)).toString('base64')}`;
  const video = await page.evaluate(async (src) => {
    const element = document.createElement('video');
    element.src = src;
    await new Promise((resolve, reject) => {
      element.onloadeddata = resolve;
      element.onerror = reject;
    });
    return [element.videoWidth, element.videoHeight, element.duration];
  }, url);
  expect(video[0]).toBe(width + (width % 2));
  expect(video[1]).toBe(height + (height % 2));
  expect(video[2]).toBeCloseTo(seconds, 1);
});

test('leaves the background out and says what the files look like', async ({ page }) => {
  await page.goto('/#text=Hi');
  await ready(page);
  const size = page.locator('#export-size');
  await openPanel(page, 'export');
  const before = await size.innerText();
  const large = page.getByRole('radio', { name: 'Large' });
  await large.check();
  await expect(size).not.toHaveText(before);
  // The option says what it leads to.
  const pixels = await page.locator('#scale-3').innerText();
  await expect(size).toContainText(pixels);
  await page.keyboard.press('Escape');

  await openTab(page, 'Look');
  await page.getByRole('button', { name: 'Background', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Background colour' });
  const none = panel.getByRole('button', { name: 'None' });
  await none.click();
  await expect(none).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/paper=none/);
  await expect(page.getByRole('button', { name: 'Swap' })).toBeDisabled();
  // An empty hex field is right while there is no colour.
  await panel.getByLabel('Hex').focus();
  await panel.getByLabel('Hex').blur();
  await expect(panel.getByText('Use three or six digits')).toBeHidden();
  const opacity = await page.locator('#banner').evaluate((banner) => {
    const context = (banner as HTMLCanvasElement).getContext('2d');
    // Only the opacity: Brave adds noise to the colours that pages read back.
    return context?.getImageData(0, 0, 1, 1).data[3];
  });
  expect(opacity).toBe(0);

  const warning = page.locator('#export-warning');
  await page.keyboard.press('Escape');
  await openPanel(page, 'export');
  await expect(warning).toBeEmpty();
  const video = page.getByRole('radio', { name: 'Video', exact: true });
  if (await video.isVisible()) {
    await video.check();
    await expect(warning).toHaveText('Videos get a white background.');
  }
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Background', exact: true }).click();

  await panel.getByRole('button', { name: 'Navy' }).click();
  await expect(warning).toBeEmpty();
  await expect(page.getByRole('button', { name: 'Swap' })).toBeEnabled();
});

test('edits pixels, undoes the edit, and shares it by link', async ({ page, context }) => {
  await page.goto('/');
  await ready(page);
  const board = page.locator('#board');
  await board.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(page.locator('#text-help')).toContainText('Your own pixels');
  await expect(page).toHaveURL(/pixels=/);

  const copy = await context.newPage();
  await copy.goto(page.url());
  await expect(copy.locator('#text-help')).toContainText('Your own pixels');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page).not.toHaveURL(/pixels=/);
});

test('takes undo and redo by keyboard, but leaves typing to the browser', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  const undo = page.getByRole('button', { name: 'Undo' });
  const redo = page.getByRole('button', { name: 'Redo' });
  await message.fill('Hello Life!');
  const board = page.locator('#board');
  await board.press('Space');
  await board.press('ArrowDown');
  await board.press('Space');
  const drawn = page.url();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page).not.toHaveURL(drawn);
  await expect(page).toHaveURL(/pixels=/);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page).not.toHaveURL(/pixels=/);
  // One undo too many must not reach the browser, which would take back the typing.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(message).toHaveValue('Hello Life!');
  await expect(undo).toBeDisabled();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.keyboard.press('Control+y');
  await expect(page).toHaveURL(drawn);
  await expect(redo).toBeDisabled();

  // An undo in the middle of a stroke would be lost under the rest of it.
  await undo.click();
  const box = await boardBox(page);
  await page.mouse.move(box.x + 4, box.y + box.height - 4);
  await page.mouse.down();
  await expect(redo).toBeDisabled();
  const stroke = page.url();
  await page.keyboard.press('ControlOrMeta+z');
  expect(page.url()).toBe(stroke);
  await page.mouse.up();

  await message.press('ControlOrMeta+z');
  await expect(message).toHaveValue('Hello Life');
  await expect(page).not.toHaveURL(/pixels=/);
  await undo.click();
  await expect(redo).toBeEnabled();
  await message.press('x');
  await expect(redo).toBeDisabled();
});

test('clears the board and moves the drawing, one undo step each', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const press = (name: string): Promise<void> =>
    page.getByRole('button', { name, exact: true }).click();
  await press('Clear');
  await expect(page.locator('#text-help')).toContainText('The board is empty');
  for (const name of ['Clear', 'Move left', 'Move up', 'Move down', 'Move right']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
  }
  await page.locator('#board').press('Space');
  const corner = page.url();
  await expect(page.getByRole('button', { name: 'Move left' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Move up' })).toBeDisabled();
  await press('Move right');
  await press('Move down');
  const drawn = drawing(page);
  expect(drawn && getPixel(drawn, 1, 1)).toBe(true);
  await press('Move left');
  await press('Move up');
  expect(page.url()).toBe(corner);
  for (let step = 0; step < 4; step++) await press('Undo');
  expect(page.url()).toBe(corner);
  await press('Undo');
  await press('Undo');
  await expect(page).not.toHaveURL(/pixels=/);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('gives the spacing back after Golly’s banner, unless it was changed', async ({ page }) => {
  await page.goto('/#gap=10');
  await ready(page);
  const slider = page.locator('#gap');
  // The field shows the useful gap, so the columns are read from the address.
  const columns = (): number => linked(page).gap;
  const label = await slider.getAttribute('aria-valuetext');
  expect(label).toBe(`At least ${await slider.inputValue()} columns`);
  const golly = (): Promise<void> => loadExample(page, 'Golly’s banner');
  const reset = page.getByRole('button', { name: 'Back to lettering' });
  const undo = page.getByRole('button', { name: 'Undo' });
  await golly();
  await golly();
  await expect.poll(columns).toBe(4);
  await reset.click();
  await expect.poll(columns).toBe(10);
  expect(await slider.getAttribute('aria-valuetext')).toBe(label);
  await undo.click();
  await expect.poll(columns).toBe(4);
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Hi');
  await expect.poll(columns).toBe(10);

  await golly();
  await slider.fill('24');
  await slider.press('Enter');
  await expect.poll(columns).toBe(24);
  await undo.click();
  await expect(page).not.toHaveURL(/pixels=/);
  expect(columns()).toBe(24);
  await golly();
  await expect.poll(columns).toBe(4);
  await slider.press('ArrowUp');
  await expect.poll(columns).toBeGreaterThan(4);
  const chosen = columns();
  expect(chosen).toBeLessThan(24);
  await reset.click();
  await expect(page).not.toHaveURL(/pixels=/);
  expect(columns()).toBe(chosen);
});

test('shows that the message is not in use while the board has its own pixels', async ({
  page,
}) => {
  await page.goto('/');
  await ready(page);
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  const colour = (): Promise<string> => message.evaluate((el) => getComputedStyle(el).color);
  const inUse = await colour();
  const reset = page.getByRole('button', { name: 'Back to lettering' });
  await expect(reset).toBeHidden();
  await loadExample(page, 'Invaders');
  await expect(page.locator('#text-help')).toContainText('replace the message');
  await expect(reset).toBeVisible();
  expect(await colour()).not.toBe(inUse);
  await page.getByRole('radio', { name: 'Bold' }).check();
  await expect(page).not.toHaveURL(/pixels=/);
  await expect.poll(colour).toBe(inUse);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page).toHaveURL(/pixels=/);
});

test('places one stone where the pointer is', async ({ page, isMobile }) => {
  await page.goto('/');
  await ready(page);
  const board = page.locator('#board');
  const help = page.locator('#board-help');
  await expect(help).toBeHidden();
  await page.getByRole('button', { name: 'About drawing' }).click();
  await expect(help.getByText('Tap to place stones')).toBeVisible({ visible: isMobile });
  await expect(help.getByText('Click or drag')).toBeVisible({ visible: !isMobile });
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  const position = { x: 4, y: 4 };
  await (isMobile ? board.tap({ position }) : board.click({ position }));
  await expect(page).toHaveURL(/pixels=/);
});

test('offers no downloads for a board without stones', async ({ page }) => {
  await page.goto('/#pixels=3.8.8');
  await expect(page.locator('#text-help')).toContainText('The board is empty');
  await expect(page.locator('#readout')).toContainText('Generation');
  await expect(page.locator('#download')).toBeDisabled();
  await page.locator('#board').press('Space');
  await expect(page.locator('#text-help')).toContainText('Your own pixels');
  await ready(page);
});

test('keeps the board still during a stroke and fills every square on the way', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Hi');
  await ready(page);
  const box = await boardBox(page);
  const cell = box.height / 10;
  const last = Math.round(box.width / cell) - 1;
  const y = box.y + cell * 9.5;

  await page.mouse.move(box.x + box.width - cell / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + cell / 2, y);
  expect((await boardBox(page)).height).toBe(box.height);
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.up();

  // Longer drawings need more columns, so the squares get smaller.
  await expect.poll(async () => (await boardBox(page)).height).not.toBe(box.height);
  const drawn = drawing(page);
  expect(drawn).not.toBeNull();
  if (!drawn) return;
  for (let column = 0; column <= last; column++) {
    expect(getPixel(drawn, column, 9), `column ${String(column)}`).toBe(true);
  }

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page).not.toHaveURL(/pixels=/);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('does not move the board when the first stone changes the text above it', async ({ page }) => {
  for (const width of [320, 375, 500]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('about:blank');
    await page.goto('/');
    await ready(page);
    const box = await boardBox(page);
    await page.mouse.move(box.x + 4, box.y + 4);
    await page.mouse.down();
    await expect(page.locator('#text-help')).toContainText('Your own pixels');
    expect((await boardBox(page)).y, `at ${String(width)} pixels`).toBe(box.y);
    await page.mouse.up();
  }
});

test('pauses and seeks', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page.locator('#seek').fill('0');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.locator('#readout')).toContainText('Generation 0 of');
});

test('steps through single generations and saves the one on show', async ({ page }) => {
  await page.goto('/#text=Hi');
  await ready(page);
  const readout = page.locator('#readout');
  const png = async (): Promise<Buffer> => {
    const picture = await contents(await save(page, 'PNG'));
    await page.keyboard.press('Escape');
    return picture;
  };
  await openTab(page, 'Motion');
  await page.getByLabel('Go to generation').fill('100');
  await page.keyboard.press('Enter');
  await expect(readout).toContainText('Generation 100 of');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const before = await png();
  await page.getByRole('button', { name: 'Forward 1 generation' }).click();
  await expect(readout).toContainText('Generation 101 of');
  await expect(page.locator('#seek')).toHaveValue('101');
  expect((await png()).equals(before)).toBe(false);
  await page.getByRole('button', { name: 'Back 1 generation' }).click();
  expect((await png()).equals(before)).toBe(true);

  await page.getByLabel('Go to generation').fill('999999');
  await page.keyboard.press('Enter');
  await expect(readout).toContainText('Generation 100 of');
  await page.getByLabel('Go to generation').blur();
  await expect(page.getByLabel('Go to generation')).toHaveValue('100');
});

test('names the generation on the timeline without announcing playback', async ({ page }) => {
  await page.goto('/#text=Hi');
  await ready(page);
  const seek = page.locator('#seek');
  const readout = page.locator('#readout');
  await expect(readout).toHaveAttribute('aria-live', 'off');
  await openTab(page, 'Motion');
  await page.locator('#jump-to').fill('100');
  await page.keyboard.press('Enter');
  await expect(seek).toHaveAttribute('aria-valuetext', 'Generation 100 of 966');
  await expect(readout).toHaveAttribute('aria-live', 'polite');
  await seek.press('ArrowRight');
  await expect(seek).toHaveAttribute('aria-valuetext', 'Generation 101 of 966');

  // Focus stays on the slider while it plays, so its text has to hold still.
  await page.locator('#play').evaluate((button: HTMLButtonElement) => {
    button.click();
  });
  await expect.poll(async () => seek.inputValue()).not.toBe('101');
  await expect(seek).toHaveAttribute('aria-valuetext', 'Generation 101 of 966');
  await page.locator('#play').click();
  const value = await seek.inputValue();
  await expect(seek).toHaveAttribute('aria-valuetext', `Generation ${value} of 966`);
});

test('keeps a paused position when the speed or the lettering changes', async ({ page }) => {
  test.slow(); // It simulates five loops.
  const position = async (): Promise<{ at: number; loop: number }> => {
    const text = (await page.locator('#readout').innerText()).replaceAll(',', '');
    const [at = 0, loop = 0] = Array.from(text.matchAll(/\d+/g), Number);
    return { at, loop };
  };
  const choose = async (label: string): Promise<void> => {
    await openTab(page, ['Slow', 'Normal', 'Fast'].includes(label) ? 'Motion' : 'Message');
    await page.getByRole('radio', { name: label, exact: true }).check();
    await expect(page.locator('#download')).toBeDisabled();
    await ready(page);
  };
  await page.goto('/#text=Hello%20World');
  await ready(page);
  // Between two frames at every speed, so the exact generation has to survive.
  await page.locator('#seek').fill('2663');
  const start = await position();
  expect(start.at).toBe(2663);

  for (const speed of ['Slow', 'Fast']) {
    await choose(speed);
    expect(await position()).toEqual(start);
  }
  await choose('Normal');
  expect(await position()).toEqual(start);

  await choose('Light');
  const light = await position();
  expect(light.loop).not.toBe(start.loop);
  expect(light.at / light.loop).toBeCloseTo(start.at / start.loop, 1);
});

test('only offers spacings that change the loop', async ({ page }) => {
  // An older link may hold any spacing.
  await page.goto('/#text=Hello%20World&gap=9');
  await ready(page);
  const gap = page.locator('#gap');
  const readout = page.locator('#readout');
  const loops = new Set<string | undefined>();
  await gap.fill('2');
  await gap.press('Enter');
  const more = page.getByRole('button', { name: 'More space' });
  await expect(page.getByRole('button', { name: 'Less space' })).toBeDisabled();
  let choices = 0;
  for (;;) {
    choices++;
    await page.waitForTimeout(200);
    await ready(page);
    loops.add(/of ([\d,]+)/.exec(await readout.innerText())?.[1]);
    if (await more.isDisabled()) break;
    const before = await gap.inputValue();
    if (choices % 2 === 0) await gap.press('ArrowUp');
    else await more.click();
    await expect(gap).not.toHaveValue(before);
  }
  expect(choices).toBeGreaterThan(2);
  expect(loops.size).toBe(choices);
});

test('copes with an empty message and the longest one', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  await message.fill('');
  await expect(page.locator('#text-help')).toContainText('Type something');
  await expect(page.locator('#export-status')).toContainText('Nothing to download');
  await expect(page.locator('#readout')).toContainText('Generation');
  await expect(page.locator('#export-size')).toBeEmpty();
  await openPanel(page, 'export');
  for (const format of ['GIF', 'PNG', 'RLE']) {
    await page.getByRole('radio', { name: format, exact: true }).check();
    await expect(page.locator('#download')).toBeDisabled();
  }
  await expect(page.locator('#copy-rle')).toBeDisabled();
  await page.reload();
  await expect(message).toHaveValue('');
  await expect(page.locator('#export-status')).toContainText('Nothing to download');
  await message.fill('W'.repeat(32));
  await expect(page.locator('#export-status')).toBeEmpty();
  await ready(page);
});

test('says when a text was cut, next to its other problems', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  const note = page.locator('#text-help');
  await message.fill('The quick brown fox jumps over the lazy dog');
  await expect(message).toHaveValue('The quick brown fox jumps over t');
  await expect(note).toContainText('Shortened to 32 characters');
  expect(linked(page).text).toBe('The quick brown fox jumps over t');
  await message.press('End');
  await message.press('Backspace');
  await expect(note).toHaveText('31 of 32 characters');
  await message.press('t');
  await expect(note).toHaveText('32 of 32 characters.');
  await message.press('h');
  await expect(note).toContainText('Shortened to 32 characters');

  await message.fill('Üß漢 quick brown foxes jump over lazy dogs');
  await expect(note).toContainText('Shortened to 32 characters');
  await expect(note).toContainText('Ü prints as U. No pixels for ß 漢 yet, so they print as “?”.');
});

test('never scrolls sideways', async ({ page }) => {
  for (const width of [320, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/how-it-works.html']) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} at ${String(width)} pixels`).toBeLessThanOrEqual(0);
    }
  }
});

test('picks colours from swatches, the shade field and a hex value', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const trigger = page.getByRole('button', { name: 'Background', exact: true });
  const panel = page.getByRole('dialog', { name: 'Background colour' });
  await openTab(page, 'Look');
  await trigger.click();
  await expect(panel).toBeInViewport({ ratio: 1 });
  await panel.getByRole('button', { name: 'Navy' }).click();
  await expect(page).toHaveURL(/paper=152a52/);
  await expect(panel.getByRole('button', { name: 'Navy' })).toHaveAttribute('aria-pressed', 'true');

  await panel.getByRole('slider', { name: 'Shade' }).press('ArrowUp');
  await expect(page).not.toHaveURL(/paper=152a52/);

  const hex = panel.getByLabel('Hex');
  await hex.fill('nope');
  await hex.press('Tab');
  await expect(panel.getByText('Use three or six digits')).toBeVisible();
  await hex.fill('#D8B56D');
  await expect(page).toHaveURL(/paper=d8b56d/);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('marks a hex value that cannot be right while it is typed', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openTab(page, 'Look');
  await page.getByRole('button', { name: 'Cells', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Cells colour' });
  const hex = panel.getByLabel('Hex');
  const error = panel.getByText('Use three or six digits, 0–9 and A–F.');

  await hex.fill('');
  await hex.pressSequentially('d8');
  await expect(hex).not.toHaveAttribute('aria-invalid');
  await hex.press('z');
  await expect(hex).toHaveAttribute('aria-invalid', 'true');
  await expect(error).toBeVisible();
  await hex.press('Backspace');
  await expect(error).toBeHidden();

  await hex.press('Tab');
  await expect(error).toBeVisible();
  // The browser fires no change event when the text ends up as it was.
  await hex.focus();
  await hex.press('End');
  await hex.press('b');
  await hex.press('Backspace');
  await expect(error).toBeHidden();
  await hex.press('Tab');
  await expect(error).toBeVisible();

  await hex.fill('1f7');
  await hex.press('Enter');
  await expect(error).toBeHidden();
  await expect(page).toHaveURL(/cells=11ff77/);
});

test('warns when the cells hardly show, also for a shared link', async ({ page }) => {
  await page.goto('/#cells=ffffff');
  await ready(page);
  const warning = page.locator('#color-warning');
  await expect(warning).toContainText('same colour');

  await openTab(page, 'Look');
  await page.getByRole('button', { name: 'Swap' }).click();
  await expect(warning).toContainText('same colour');

  await page.getByRole('button', { name: 'Background', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Background colour' });
  await panel.getByRole('button', { name: 'Shell' }).click();
  await expect(warning).toContainText('little contrast');
  await panel.getByRole('button', { name: 'Navy' }).click();
  await expect(warning).toBeEmpty();
});

test('announces the colour warning once a drag settles, not at every step', async ({ page }) => {
  await page.clock.install();
  await page.goto('/#text=Hi');
  await ready(page);
  await openTab(page, 'Look');
  await page.getByRole('button', { name: 'Cells', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Cells colour' });
  await expect(panel).toBeInViewport({ ratio: 1 });
  const box = await panel.getByRole('slider', { name: 'Shade' }).boundingBox();
  if (!box) throw new Error('The shade field has no box');
  const warning = page.locator('#color-warning');
  await warning.evaluate((element) => {
    element.dataset.changes = '0';
    new MutationObserver(() => {
      element.dataset.changes = String(Number(element.dataset.changes) + 1);
    }).observe(element, { childList: true });
  });

  // With the clock stopped, a slow computer cannot turn one drag into several.
  await page.clock.pauseAt(Date.now() + 60_000);
  const [x, dark, light] = [box.x + 1, box.y + box.height - 1, box.y + 1];
  await page.mouse.move(x, dark);
  await page.mouse.down();
  await page.mouse.move(x, light, { steps: 10 });
  await page.clock.runFor(300);
  await page.mouse.move(x, dark, { steps: 10 });
  await page.mouse.move(x, light, { steps: 10 });
  await expect(page).toHaveURL(/cells=f/);
  await expect(warning).toHaveAttribute('data-changes', '0');
  await page.clock.runFor(1000);
  await expect(warning).toContainText('little contrast');
  await expect(warning).toHaveAttribute('data-changes', '1');
  await page.mouse.up();
});

test('fills the room it has at any tape length', async ({ page }) => {
  for (const tape of [30, 90, 110, 125, 160]) {
    await page.goto('about:blank');
    await page.goto(`/#text=Hello+World&tape=${String(tape)}`);
    // The first frame sets the size; the rest of the loop does not matter here.
    await expect(page.locator('#readout')).toContainText('generation', { ignoreCase: true });
    const filled = await page.locator('#banner').evaluate((banner) => {
      const stage = banner.parentElement;
      if (!stage) return 0;
      const style = getComputedStyle(stage);
      const width = stage.clientWidth - 2 * Number.parseFloat(style.paddingLeft);
      const height = stage.clientHeight - 2 * Number.parseFloat(style.paddingTop);
      const box = banner.getBoundingClientRect();
      return Math.max(box.width / width, box.height / height);
    });
    expect(filled, `with ${String(tape)} columns`).toBeGreaterThan(0.94);
    expect(filled, `with ${String(tape)} columns`).toBeLessThan(1.01);
  }
});

test('pins the magnifier by pointer and changes its zoom', async ({ page, isMobile }) => {
  await page.goto('/');
  await ready(page);
  const hint = page.locator('#loupe-hint');
  await expect(hint.getByText('Tap the banner')).toBeVisible({ visible: isMobile });
  await expect(hint.getByText('Move over the banner')).toBeVisible({ visible: !isMobile });
  const banner = page.locator('#banner');
  const loupe = page.locator('#loupe');
  const pin = page.getByLabel('Pin magnifier');
  const press = (): Promise<void> => (isMobile ? banner.tap() : banner.click());
  await press();
  await expect(pin).toBeChecked();
  await expect(hint).toBeHidden();
  await openPanel(page, 'magnifier');
  await page.getByLabel('Close', { exact: true }).check();
  await expect(loupe).toBeVisible();
  await page.keyboard.press('Escape');
  await press();
  await expect(pin).not.toBeChecked();
  await expect(loupe).toBeHidden();
});

test('plays, pauses and steps by keyboard while the banner has focus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto('/#text=Hi');
  await ready(page);
  const readout = page.locator('#readout');
  const toggle = page.locator('#play');
  await page.locator('#banner').focus();
  const top = await page.evaluate(() => scrollY);
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAccessibleName('Play');
  const at = Number(await page.locator('#seek').inputValue());
  await page.keyboard.press('.');
  await expect(readout).toContainText(`Generation ${String(at + 1)} of`);
  await page.keyboard.press(',');
  await expect(readout).toContainText(`Generation ${String(at)} of`);
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAccessibleName('Pause');
  expect(await page.evaluate(() => scrollY)).toBe(top);

  // The same while the small banner sticks to the top.
  await page.locator('#tape').evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
  });
  const scrolled = await page.evaluate(() => scrollY);
  expect(scrolled).toBeGreaterThan(top);
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAccessibleName('Play');
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAccessibleName('Pause');
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);

  // Everywhere else, Space does what it always did.
  await page.locator('#more summary').press('Space');
  await page.locator('#galaxies').press('Space');
  await expect(page.locator('#more-changed')).toHaveText('1 changed');
  await page.locator('#text').press('Space');
  await expect(toggle).toHaveAccessibleName('Pause');
});

test('works the magnifier by keyboard alone', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const banner = page.locator('#banner');
  const loupe = page.locator('#loupe');
  const pin = page.getByLabel('Pin magnifier');
  await banner.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(loupe).toBeVisible();
  await page.keyboard.press('+');
  await expect(page.getByLabel('Close', { exact: true })).toBeChecked();
  await banner.blur();
  await expect(loupe).toBeHidden();

  await banner.focus();
  await page.keyboard.press('Enter');
  await expect(pin).toBeChecked();
  await banner.blur();
  await expect(loupe).toBeVisible();
  await banner.focus();
  await page.keyboard.press('Escape');
  await expect(loupe).toBeHidden();
  await expect(pin).not.toBeChecked();

  await openPanel(page, 'magnifier');
  await pin.press('Space');
  await expect(loupe).toBeVisible();
});

test('starts with a readable tape on phones without changing links', async ({ page, isMobile }) => {
  await page.goto('/');
  await ready(page);
  await expect(page.getByLabel(isMobile ? 'Tape only' : 'Part machine')).toBeChecked();
  const link = page.url();
  await page.setViewportSize(isMobile ? { width: 1280, height: 800 } : { width: 375, height: 800 });
  await page.goto('about:blank');
  await page.goto(link);
  await ready(page);
  await expect(page.getByLabel(isMobile ? 'Tape only' : 'Part machine')).toBeChecked();
});

test('shows slider values without moving the page', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openTab(page, 'Look');
  const height = (): Promise<number> => page.locator('#controls').evaluate((el) => el.scrollHeight);
  const before = await height();
  for (const [value, columns] of [
    ['30', '30 columns'],
    ['160', '160 columns'],
  ] as const) {
    await page.locator('#tape').fill(value);
    await expect(page.locator('#tape-number')).toHaveValue(value);
    await expect(page.locator('#tape')).toHaveAttribute('aria-valuetext', columns);
    expect(await height()).toBe(before);
  }
});

test('changes numbers with the wheel, but not while the page scrolls past', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Phones have no wheel');
  await page.goto('/#text=Hi&tape=100');
  await ready(page);
  const number = page.locator('#tape-number');
  const gap = page.locator('#gap');
  const start = Number(await number.inputValue());
  await number.scrollIntoViewIfNeeded();
  const scrolled = await page.evaluate(() => scrollY);
  await number.hover();
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => Number(await number.inputValue())).toBeGreaterThan(start);
  await page.mouse.wheel(0, 100);
  await expect(number).toHaveValue(String(start));
  const space = Number(await gap.inputValue());
  await gap.hover();
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => Number(await gap.inputValue())).toBeGreaterThan(space);
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);

  // A scroll that began elsewhere goes on over the field.
  await number.evaluate((field) => {
    const wheel = (target: Element): boolean =>
      target.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }),
      );
    wheel(document.body);
    wheel(field);
  });
  await expect(number).toHaveValue(String(start));
});

test('keeps the export panel and its buttons in place for every format', async ({ page }) => {
  await page.goto('/#text=Hi');
  await ready(page);
  await openPanel(page, 'export');
  const places = new Set<string>();
  for (const name of ['GIF', 'Video', 'PNG', 'RLE']) {
    const format = page.getByRole('radio', { name, exact: true });
    if (!(await format.isVisible())) continue;
    await format.check();
    // The sheet of a phone slides in.
    await page
      .locator('#export-panel')
      .evaluate((panel) => Promise.all(panel.getAnimations().map(({ finished }) => finished)));
    places.add(
      await page.evaluate(() =>
        ['#export-panel', '#download']
          .map((id) => document.querySelector(id)?.getBoundingClientRect())
          .map((box) => `${String(box?.top)} ${String(box?.bottom)}`)
          .join(),
      ),
    );
  }
  expect(places.size).toBe(1);
});

test('keeps a smaller banner in view that never covers the focused control', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openPanel(page, 'magnifier');
  await page.getByLabel('Pin magnifier').check();
  await page.keyboard.press('Escape');
  // Where the pinned magnifier points, as a fraction of the banner, and what covers the page.
  const measure = (): Promise<{ x: number; y: number; top: number; bottom: number }> =>
    page.evaluate(() => {
      const box = (id: string): DOMRect =>
        document.getElementById(id)?.getBoundingClientRect() ?? new DOMRect();
      const [banner, loupe, stage] = [box('banner'), box('loupe'), box('stage')];
      return {
        x: (loupe.x + loupe.width / 2 - banner.x) / banner.width,
        y: (loupe.y + loupe.height / 2 - banner.y) / banner.height,
        top: banner.top,
        bottom: stage.bottom,
      };
    });
  const pageHeight = (): Promise<number> =>
    page.evaluate(() => document.documentElement.scrollHeight);

  await openTab(page, 'Look');
  // Going backwards, controls come in from under the banner.
  await page.locator('#more').evaluate((el: HTMLDetailsElement) => {
    el.open = true;
  });
  const before = await pageHeight();
  await page.locator('#galaxies').focus();
  for (let i = 0; i < 12; i++) {
    const focused = await page.evaluate(() => ({
      id: document.activeElement?.id ?? '',
      top: (
        document.activeElement?.closest('label') ?? document.activeElement
      )?.getBoundingClientRect().top,
    }));
    // A phone has fewer stops, and the banner itself is no control under it.
    if (focused.id === 'banner') break;
    const { bottom } = await measure();
    expect(focused.top, `stop ${String(i)}, ${focused.id}`).toBeGreaterThanOrEqual(bottom);
    await page.keyboard.press('Shift+Tab');
  }

  await page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect.poll(async () => (await measure()).top).toBeGreaterThanOrEqual(0);
  const { x, y, bottom } = await measure();
  expect(x).toBeCloseTo(0.5, 1);
  expect(y).toBeCloseTo(0.5, 1);
  expect(bottom).toBeLessThan((page.viewportSize()?.height ?? 0) / 4);
  expect(await pageHeight()).toBe(before);
});

test('leads to how it works and back without losing the banner', async ({ page }) => {
  await page.goto('/#text=Hi&crop=tape');
  await ready(page);
  await page.locator('#board').press('Space');
  await expect(page).toHaveURL(/pixels=/);
  const { hash } = new URL(page.url());
  await page.getByRole('navigation').getByRole('link', { name: 'How it works' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'How it works' })).toBeVisible();
  await expect(page).toHaveTitle(/^How it works/);
  await expect(page.getByRole('navigation').locator('[aria-current]')).toHaveText('How it works');
  const picture = page.getByRole('img', { name: 'The machine for one row of pixels' });
  for (const part of ['Loop', 'Copier', 'Launcher', 'Spaceships', 'Eater']) {
    const label = picture.getByText(part, { exact: true });
    await expect(label).toBeVisible();
    await page.getByRole('button', { name: part, exact: true }).focus();
    await expect(label).toHaveClass(/current/);
    await expect(picture.locator('.cells.current')).toHaveCount(1);
  }
  await page.getByRole('link', { name: 'Back to your banner' }).click();
  await expect(page.locator('#text-help')).toContainText('your own pixels', { ignoreCase: true });
  expect(new URL(page.url()).hash).toBe(hash);
});

test('runs the examples, but not for those who prefer no motion', async ({ page }) => {
  const picture = (): Promise<string> =>
    page.locator('#sample-glider').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await page.goto('/how-it-works.html');
  const first = await picture();
  await expect.poll(picture).not.toBe(first);
  await page.getByRole('button', { name: 'Pause the examples' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play the examples' })).toBeVisible();
});

test('shows the banner alone from a link, and leads to the editor and back', async ({ page }) => {
  await page.goto('/#text=Hi&view=banner');
  const visible = (): Promise<string[]> =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll('button, input, a, h1, p'))
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => el.id),
    );
  const stage = page.locator('#stage');
  await expect(stage).toHaveCSS('height', `${String(page.viewportSize()?.height)}px`);
  expect(await visible()).toEqual(['stage-play', 'stage-full-screen', 'edit']);

  await page.getByRole('link', { name: 'Edit' }).click();
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('Hi');
  await expect(page.locator('#banner')).toBeFocused();
  await expect(page).toHaveURL(/#text=Hi$/);
  await page.getByRole('radio', { name: 'Bold' }).check();
  await expect(page).toHaveURL(/#text=Hi&type=bold$/);

  await openPanel(page, 'share');
  await page.getByRole('link', { name: 'Open banner' }).press('Enter');
  await expect(page).toHaveURL(/type=bold&view=banner$/);
  await expect(page.locator('#banner')).toBeFocused();
  await expect(page.locator('#share')).toBeHidden();
  await page.goBack();
  await expect(page.locator('#share')).toBeFocused();
});

test('goes full screen by keyboard and gives the focus back', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The emulated phone has the keyboard of a computer');
  await page.goto('/#text=Hi');
  const open = page.locator('#full-screen');
  await open.press('Enter');
  const leave = page.getByRole('button', { name: 'Exit full screen' });
  await expect(leave).toBeVisible();
  await expect(page.locator('#banner')).toBeFocused();
  await expect(page.locator('#edit')).toBeHidden();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await leave.press('Enter');
  await expect(open).toBeFocused();
  await expect(page).toHaveURL(/#text=Hi$/);
});

test('runs inside a page that shows through, and can start without motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.goto('/#text=Hi&paper=none');
  await page.evaluate(() => {
    navigator.clipboard.writeText = (code) => {
      document.body.innerHTML = code;
      document.body.style.background = 'rgb(0, 200, 0)';
      return Promise.resolve();
    };
  });
  await ready(page);
  await openPanel(page, 'share');
  await page.locator('#copy-embed').click();
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('#edit')).toHaveAttribute('target', '_blank');
  const play = frame.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeVisible();
  // The corner of the frame is the colour of the page behind it.
  const shot = (await page.locator('iframe').screenshot()).toString('base64');
  const corner = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context?.drawImage(image, 0, 0);
    return Array.from(context?.getImageData(1, 1, 1, 1).data ?? []);
  }, shot);
  // Brave adds a little noise to the colours that pages read back.
  expect(corner[0]).toBeLessThan(10);
  expect(corner[1]).toBeGreaterThan(190);
  await play.click();
  await expect(frame.getByRole('button', { name: 'Pause', exact: true })).toBeAttached();
});

test('follows the system into the dark and leaves the banner’s colours alone', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/#text=Hi');
  await ready(page);
  const look = (): Promise<{ stone: number; page: string; banner: string }> =>
    page.evaluate(() => {
      // The first letter has a stone in the corner.
      const board = document.getElementById('board') as HTMLCanvasElement;
      const at = Math.round(board.height / 10 / 2);
      return {
        stone: board.getContext('2d')?.getImageData(at, at, 1, 1).data[1] ?? -1,
        page: getComputedStyle(document.body).backgroundColor,
        banner: document.getElementById('stage')?.style.getPropertyValue('--banner-paper') ?? '',
      };
    });
  const [light, link] = [await look(), page.url()];
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(async () => (await look()).stone).toBeGreaterThan(200);
  const dark = await look();
  expect(light.stone).toBeLessThan(60);
  expect(dark.page).not.toBe(light.page);
  expect(dark.banner).toBe(light.banner);
  expect(page.url()).toBe(link);
});

test('keeps a chosen theme on every page, and out of the link', async ({ page }) => {
  const theme = (): Promise<string[]> =>
    page.evaluate(() => [
      document.documentElement.dataset.theme ?? '',
      getComputedStyle(document.documentElement).colorScheme,
      document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content ?? '',
    ]);
  const light = ['light', 'light', '#fbfcfb'];
  const dark = ['dark', 'dark', '#0c100e'];
  const button = page.locator('#theme');
  // Each press goes on to the next of three: same as system, light, dark.
  for (const [system, name, expected] of [
    ['dark', 'light', light],
    ['light', 'dark', dark],
  ] as const) {
    await page.emulateMedia({ colorScheme: system });
    await page.goto('about:blank');
    await page.goto('/#text=Hi');
    const link = page.url();
    await button.press('Enter');
    expect(await theme()).toEqual(expected);
    await expect(button).toHaveAccessibleName(`Theme: ${name}`);
    expect(page.url()).toBe(link);
    await page.reload();
    expect(await theme()).toEqual(expected);
    await page.goto('/how-it-works.html');
    expect(await theme()).toEqual(expected);
  }
  await button.click();
  await expect(button).toHaveAccessibleName('Theme: same as system');
  expect(await theme()).toEqual(light);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(theme).toEqual(dark);
});

test('keeps the header in place between the pages, and the footer at the lower end', async ({
  page,
}) => {
  const places = (): Promise<string[]> =>
    page.locator('.wordmark, .bar nav a, #theme').evaluateAll((elements) =>
      elements.map((element) => {
        const { x, y, width } = element.getBoundingClientRect();
        return [x, y, width].map(Math.round).join(' ');
      }),
    );
  for (const width of [1280, 700, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#text=Hi');
    await expect(page.locator('#theme .icon')).toBeVisible();
    const editor = await places();
    await page.goto('/how-it-works.html');
    await expect(page.locator('#theme .icon')).toBeVisible();
    expect(await places()).toEqual(editor);
  }

  await page.setViewportSize({ width: 1600, height: 1600 });
  await page.goto('/');
  const below = await page
    .locator('.credits')
    .evaluate((el) => innerHeight - el.getBoundingClientRect().bottom);
  expect(below).toBeCloseTo(0, 0);
});

test('starts with a preset and changes both colours in one click', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openTab(page, 'Look');
  const preset = (name: string): Locator => page.getByRole('button', { name, exact: true });
  await expect(preset('Phosphor')).toHaveAttribute('aria-pressed', 'true');
  await preset('Blueprint').click();
  await expect(preset('Blueprint')).toHaveAttribute('aria-pressed', 'true');
  await expect(preset('Phosphor')).toHaveAttribute('aria-pressed', 'false');
  expect(linked(page).palette).toEqual({ cells: '#dcebff', background: '#1f4e8c' });

  await page.goto('about:blank');
  await page.goto('/#text=Hi');
  await openTab(page, 'Look');
  await expect(preset('Golly')).toHaveAttribute('aria-pressed', 'true');
});

test('fits the header, the toolbars and the message where they belong', async ({ page }) => {
  const heights = (): Promise<Record<string, number>> =>
    page.evaluate(() =>
      Object.fromEntries(
        ['.bar', '.toolbar', '.board-actions', '#undo'].map((name) => [
          name,
          document.querySelector(name)?.getBoundingClientRect().height ?? 0,
        ]),
      ),
    );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.locator('#text')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#presets')).toBeInViewport({ ratio: 1 });
  expect((await heights())['.toolbar']).toBeLessThan(65);

  await page.setViewportSize({ width: 375, height: 700 });
  const phone = await heights();
  expect(phone['.bar']).toBeLessThan(65);
  expect(phone['.toolbar']).toBeLessThan(120);
  expect(phone['.board-actions']).toBe(44);
  expect(phone['#undo']).toBe(44);
  // Buttons that no longer fit would run into each other.
  const overlaps = await page.evaluate(() =>
    ['.bar', '.board-actions', '.toolbar'].flatMap((name) => {
      const boxes = Array.from(
        document.querySelectorAll(`${name} :is(a, button, input)`),
        (element) => element.getBoundingClientRect(),
      ).filter(({ width }) => width > 0);
      return boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .filter(
            (b) =>
              a.left < b.right - 1 &&
              b.left < a.right - 1 &&
              a.top < b.bottom - 1 &&
              b.top < a.bottom - 1,
          )
          .map(() => name),
      );
    }),
  );
  expect(overlaps).toEqual([]);
});

test('offers play, share and export beside the small banner', async ({ page, isMobile }) => {
  await page.goto('/#text=Hi');
  await ready(page);
  const side = page.locator('#stage-side');
  await expect(side).toBeHidden();
  await page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect(side).toBeVisible();
  const scrolled = await page.evaluate(() => scrollY);
  await page.locator('#banner').focus();
  await page.keyboard.press('Tab');
  await expect(side.getByRole('button', { name: 'Pause' })).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);
  await side.getByRole('button', { name: 'Pause' }).click();
  await expect(side.getByRole('button', { name: 'Play' })).toBeVisible();
  // A phone has it in the bar at the bottom, wherever the page is.
  await (isMobile ? page.locator('#export') : side.getByRole('button', { name: 'Export' })).click();
  const panel = page.locator('#export-panel');
  await expect(panel).toBeInViewport({ ratio: 1 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Download GIF' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('hi.gif');
  // The banner and the buttons do not cover each other.
  const boxes = await page.evaluate(() =>
    ['banner', 'side-play'].map((id) => {
      const box = document.getElementById(id)?.getBoundingClientRect();
      return {
        right: box?.right ?? 0,
        bottom: box?.bottom ?? 0,
        left: box?.left ?? 0,
        top: box?.top ?? 0,
      };
    }),
  );
  const [banner, play] = boxes;
  expect(
    (banner?.right ?? 0) <= (play?.left ?? 0) || (banner?.bottom ?? 0) <= (play?.top ?? 0),
  ).toBe(true);
});

test('explains settings on hover, by keyboard and by touch', async ({ page, isMobile }) => {
  await page.goto('/#text=Hi');
  await openTab(page, 'Look');
  const info = page.getByRole('button', { name: 'About what to show' });
  const text = page.locator('#crop-help');
  await expect(info).toHaveAccessibleDescription(/machine on the right/);
  if (isMobile) await info.tap();
  else await info.hover();
  await expect(text).toBeVisible();
  if (isMobile) await info.tap();
  else await page.mouse.move(0, 0);
  await expect(text).toBeHidden();
  await info.press('Enter');
  await expect(text).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(text).toBeHidden();
});

test('lists the keys in a dialog', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones have no use for the list');
  await page.goto('/#text=Hi');
  const open = page.getByRole('button', { name: 'Keyboard shortcuts' });
  await open.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dialog).toContainText('Back or on one generation');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});

test('shows warnings without moving the settings', async ({ page }) => {
  await page.goto('/#text=Hi');
  await ready(page);
  await openTab(page, 'Look');
  const top = (): Promise<number> =>
    page.locator('#tape').evaluate((el) => el.getBoundingClientRect().top + scrollY);
  const before = await top();
  await page.goto('/#text=Hi&cells=ffffff');
  await expect(page.locator('#color-warning')).toContainText('same colour');
  expect(await top()).toBe(before);
  await openTab(page, 'Message');
  await page
    .getByRole('textbox', { name: 'Message', exact: true })
    .fill('Üß漢 quick brown foxes jump over dogs');
  await expect(page.locator('#text-help')).toHaveClass(/warning/);
  expect(
    await page.locator('#gap').evaluate((el) => el.getBoundingClientRect().height),
  ).toBeGreaterThan(0);
});

test('shows the message and the export button on a phone at once', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The layout for phones');
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await ready(page);
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  await expect(message).toBeInViewport({ ratio: 1 });
  // A keyboard takes about 300 of the 667 pixels, and the banner stays above it as well.
  const bottom = (locator: Locator): Promise<number> =>
    locator.evaluate((element) => element.getBoundingClientRect().bottom);
  expect(await bottom(message)).toBeLessThan(667 - 300);
  expect(await bottom(page.locator('#banner'))).toBeLessThan(await bottom(message));

  const share = page.getByRole('button', { name: 'Export', exact: true });
  await expect(share).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect(share).toBeInViewport({ ratio: 1 });
  // The last line of the page ends above the bar.
  const bar = await page.locator('.page-actions').boundingBox();
  expect(await bottom(page.locator('.credits'))).toBeLessThanOrEqual(bar?.y ?? 0);
});

test('fits every group of settings into the narrowest phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The layout for phones');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await ready(page);
  await page.locator('#more').evaluate((el: HTMLDetailsElement) => {
    el.open = true;
  });
  for (const name of ['Message', 'Look', 'Motion'] as const) {
    await openTab(page, name);
    const outside = await page.locator('main *').evaluateAll((elements) =>
      elements
        .filter((el) => el.checkVisibility() && !el.closest('.board-scroller, .visually-hidden'))
        .filter((el) => el.getBoundingClientRect().right > innerWidth)
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(outside, name).toEqual([]);
  }
});

test('switches the settings of a phone by keyboard, and has none hidden elsewhere', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await ready(page);
  const look = page.locator('#look-settings');
  if (!isMobile) {
    await expect(page.getByRole('tablist')).toBeHidden();
    await expect(look).toBeVisible();
    await expect(page.getByRole('region', { name: 'Look' })).toBeVisible();
  } else {
    await expect(look).toBeHidden();
    await page.getByRole('tab', { name: 'Message' }).press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Look' })).toBeFocused();
    await expect(page.getByRole('tabpanel', { name: 'Look' })).toBeVisible();
    await expect(page.locator('#message-settings .row').first()).toBeHidden();
    // Turned on its side, a phone gets everything back where a wide window has it.
    await page.setViewportSize({ width: 1000, height: 420 });
    await expect(page.locator('#motion-settings')).toBeVisible();
    await expect(page.locator('#toolbar #jump')).toBeVisible();
    await expect(page.locator('#toolbar #step-back')).toBeVisible();
  }
});
