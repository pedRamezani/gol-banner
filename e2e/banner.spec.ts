import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Page } from '@playwright/test';
import { getPixel, type Bitmap } from '../src/ticker/bitmap';
import { decodeSettings, type Settings } from '../src/ui/settings';

async function ready(page: Page): Promise<void> {
  await expect(page.locator('#save-gif')).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator('#readout')).toContainText('Generation');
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
  await page.getByLabel('Message', { exact: true }).fill('Hi Bob');
  await expect(page.locator('#save-gif')).toBeDisabled();
  await ready(page);

  const save = async (name: string): Promise<Download> => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name }).click(),
    ]);
    return download;
  };
  const gif = await save('Download GIF');
  expect(gif.suggestedFilename()).toBe('hi-bob.gif');
  expect((await contents(gif)).subarray(0, 6).toString()).toBe('GIF89a');
  const png = await save('PNG');
  expect((await contents(png)).subarray(1, 4).toString()).toBe('PNG');
  const rle = await save('RLE for Golly');
  const pattern = (await contents(rle)).toString();
  expect(pattern).toContain('rule = B3/S23');
  await page.getByRole('button', { name: 'Copy RLE' }).click();
  await expect(page.locator('#copy-rle')).toHaveText('Copied');
  await expect(page.locator('html')).toHaveAttribute('data-copied', pattern);
  await expect(page.locator('#copy-rle')).toHaveText('Copy RLE');
});

test('saves a video of the size and duration it announces', async ({ page }) => {
  // One pixel per dot gives an odd size, which videos round up.
  await page.goto('/#text=Hi&crop=machine&scale=1');
  await ready(page);
  const size = await page.locator('#export-size').innerText();
  const [width = 0, height = 0, seconds = 0] = Array.from(size.matchAll(/[\d.]+/g), Number);
  const button = page.locator('#save-video');
  const possible = await page.evaluate(() => 'VideoEncoder' in window);
  test.skip(!possible, 'This browser cannot encode videos');
  await expect(button).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  await expect(page.locator('#export-status')).toContainText(/Saved hi\.(mp4|webm)/);
  await expect(button).toHaveText('Video');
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
  const before = await size.innerText();
  await page.getByRole('radio', { name: 'Large' }).check();
  await expect(size).not.toHaveText(before);

  await page.getByRole('button', { name: 'Background', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Background colour' });
  const none = panel.getByRole('button', { name: 'None' });
  await none.click();
  await expect(none).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/paper=none/);
  await expect(size).toContainText('Videos get a white background');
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

  await panel.getByRole('button', { name: 'Navy' }).click();
  await expect(size).not.toContainText('Videos');
  await expect(page.getByRole('button', { name: 'Swap' })).toBeEnabled();
});

test('edits pixels, undoes the edit, and shares it by link', async ({ page, context }) => {
  await page.goto('/');
  await ready(page);
  const board = page.locator('#board');
  await board.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(page.locator('#text-help')).toContainText('your own pixels');
  await expect(page).toHaveURL(/pixels=/);

  const copy = await context.newPage();
  await copy.goto(page.url());
  await expect(copy.locator('#text-help')).toContainText('your own pixels');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page).not.toHaveURL(/pixels=/);
});

test('takes undo and redo by keyboard, but leaves typing to the browser', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const message = page.getByLabel('Message', { exact: true });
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

test('gives the spacing back after Golly’s banner, unless the slider moved', async ({ page }) => {
  await page.goto('/#gap=10');
  await ready(page);
  const slider = page.locator('#gap');
  // The slider counts through stops, so the columns are read from the address.
  const columns = (): number => linked(page).gap;
  const label = await slider.getAttribute('aria-valuetext');
  const shown = await page.locator('#gap-value').innerText();
  expect(label).toBe(`At least ${shown.replace('+', '')}`);
  const golly = page.getByRole('button', { name: 'Load Golly’s banner' });
  const reset = page.getByRole('button', { name: 'Back to lettering' });
  const undo = page.getByRole('button', { name: 'Undo' });
  await golly.click();
  await golly.click();
  await expect.poll(columns).toBe(4);
  await reset.click();
  await expect.poll(columns).toBe(10);
  expect(await slider.getAttribute('aria-valuetext')).toBe(label);
  await undo.click();
  await expect.poll(columns).toBe(4);
  await page.getByLabel('Message', { exact: true }).fill('Hi');
  await expect.poll(columns).toBe(10);

  await golly.click();
  await slider.press('End');
  await expect.poll(columns).toBe(24);
  await undo.click();
  await expect(page).not.toHaveURL(/pixels=/);
  expect(columns()).toBe(24);
  await golly.click();
  await expect.poll(columns).toBe(4);
  await slider.press('ArrowRight');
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
  const message = page.getByLabel('Message', { exact: true });
  const colour = (): Promise<string> => message.evaluate((el) => getComputedStyle(el).color);
  const inUse = await colour();
  await page.getByRole('button', { name: 'Load Golly’s banner' }).click();
  await expect(page.locator('#text-help')).toContainText('changing the lettering replaces them');
  expect(await colour()).not.toBe(inUse);
  await page.getByRole('radio', { name: 'Bold' }).check();
  await expect(page).not.toHaveURL(/pixels=/);
  expect(await colour()).toBe(inUse);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page).toHaveURL(/pixels=/);
});

test('places one stone where the pointer is', async ({ page, isMobile }) => {
  await page.goto('/');
  await ready(page);
  const board = page.locator('#board');
  const help = page.locator('#board-help');
  await expect(help.getByText('Tap to place stones')).toBeVisible({ visible: isMobile });
  await expect(help.getByText('Click or drag')).toBeVisible({ visible: !isMobile });
  const position = { x: 4, y: 4 };
  await (isMobile ? board.tap({ position }) : board.click({ position }));
  await expect(page).toHaveURL(/pixels=/);
});

test('offers no downloads for a board without stones', async ({ page }) => {
  await page.goto('/#pixels=3.8.8');
  await expect(page.locator('#text-help')).toContainText('The board is empty');
  await expect(page.locator('#readout')).toContainText('Generation');
  await expect(page.locator('#save-gif')).toBeDisabled();
  await page.locator('#board').press('Space');
  await expect(page.locator('#text-help')).toContainText('your own pixels');
  await ready(page);
});

test('keeps the board still during a stroke and fills every square on the way', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Message', { exact: true }).fill('Hi');
  await ready(page);
  const box = await boardBox(page);
  const cell = box.height / 10;
  const last = Math.round(box.width / cell) - 1;
  const y = box.y + cell * 9.5;

  await page.mouse.move(box.x + box.width - cell / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + cell / 2, y);
  expect((await boardBox(page)).width).toBe(box.width);
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.up();

  await expect.poll(async () => (await boardBox(page)).width).not.toBe(box.width);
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
    await expect(page.locator('#text-help')).toContainText('your own pixels');
    expect((await boardBox(page)).y, `at ${String(width)} pixels`).toBe(box.y);
    await page.mouse.up();
  }
});

test('pauses and seeks', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page.locator('#seek').fill('0');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(page.locator('#readout')).toContainText('Generation 0 of');
});

test('steps through single generations and saves the one on show', async ({ page }) => {
  await page.goto('/#text=Hi');
  await ready(page);
  const readout = page.locator('#readout');
  const png = async (): Promise<Buffer> => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'PNG' }).click(),
    ]);
    return contents(download);
  };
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
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(readout).toContainText('Generation 100 of');
});

test('names the generation on the timeline without announcing playback', async ({ page }) => {
  await page.goto('/#text=Hi');
  await ready(page);
  const seek = page.locator('#seek');
  const readout = page.locator('#readout');
  await expect(readout).toHaveAttribute('aria-live', 'off');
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
    await page.getByRole('radio', { name: label, exact: true }).check();
    await expect(page.locator('#save-gif')).toBeDisabled();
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
  await gap.press('Home');
  const steps = Number(await gap.getAttribute('max'));
  for (let step = 0; step <= steps; step++) {
    if (step > 0) await gap.press('ArrowRight');
    await expect(gap).toHaveValue(String(step));
    await page.waitForTimeout(200);
    await ready(page);
    loops.add(/of ([\d,]+)/.exec(await readout.innerText())?.[1]);
  }
  expect(loops.size).toBe(steps + 1);
});

test('copes with an empty message and the longest one', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const message = page.getByLabel('Message', { exact: true });
  await message.fill('');
  await expect(page.locator('#text-help')).toContainText('Type something');
  await expect(page.locator('#export-status')).toContainText('Nothing to download');
  await expect(page.locator('#readout')).toContainText('Generation');
  await expect(page.locator('#export-size')).toBeEmpty();
  for (const id of ['#save-gif', '#save-video', '#save-png', '#save-rle', '#copy-rle']) {
    await expect(page.locator(id)).toBeDisabled();
  }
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
  const message = page.getByLabel('Message', { exact: true });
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
    await page.goto('/');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `at ${String(width)} pixels`).toBeLessThanOrEqual(0);
  }
});

test('picks colours from swatches, the shade field and a hex value', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const trigger = page.getByRole('button', { name: 'Background', exact: true });
  const panel = page.getByRole('dialog', { name: 'Background colour' });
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
  await page.goto('/');
  await ready(page);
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
  await expect(page.getByText('Tap the banner')).toBeVisible({ visible: isMobile });
  await expect(page.getByText('Move over the banner')).toBeVisible({ visible: !isMobile });
  const banner = page.locator('#banner');
  const loupe = page.locator('#loupe');
  const pin = page.getByLabel('Pin magnifier');
  const press = (): Promise<void> => (isMobile ? banner.tap() : banner.click());
  await press();
  await expect(pin).toBeChecked();
  await page.getByLabel('Close', { exact: true }).check();
  await expect(loupe).toBeVisible();
  await press();
  await expect(pin).not.toBeChecked();
  await expect(loupe).toBeHidden();
});

test('plays, pauses and steps by keyboard while the banner has focus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto('/#text=Hi');
  await ready(page);
  const readout = page.locator('#readout');
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await page.locator('#banner').focus();
  const top = await page.evaluate(() => scrollY);
  await page.keyboard.press('Space');
  await expect(play).toBeVisible();
  const at = Number(await page.locator('#seek').inputValue());
  await page.keyboard.press('.');
  await expect(readout).toContainText(`Generation ${String(at + 1)} of`);
  await page.keyboard.press(',');
  await expect(readout).toContainText(`Generation ${String(at)} of`);
  await page.keyboard.press('Space');
  await expect(pause).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(top);

  // The same while the small banner sticks to the top.
  await page.locator('#tape').evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
  });
  const scrolled = await page.evaluate(() => scrollY);
  expect(scrolled).toBeGreaterThan(top);
  await page.keyboard.press('Space');
  await expect(play).toBeVisible();
  await page.keyboard.press('Space');
  await expect(pause).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);

  // Everywhere else, Space does what it always did.
  await page.locator('#galaxies').press('Space');
  await page.locator('#text').press('Space');
  await expect(pause).toBeVisible();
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

  await pin.press('Space');
  await expect(loupe).toBeVisible();
});

test('starts with a readable tape on phones without changing links', async ({ page, isMobile }) => {
  await page.goto('/');
  await ready(page);
  await expect(page.getByLabel(isMobile ? 'Tape only' : 'Part of machine')).toBeChecked();
  const link = page.url();
  await page.setViewportSize(isMobile ? { width: 1280, height: 800 } : { width: 375, height: 800 });
  await page.goto('about:blank');
  await page.goto(link);
  await ready(page);
  await expect(page.getByLabel(isMobile ? 'Tape only' : 'Part of machine')).toBeChecked();
});

test('shows slider values without moving the page', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const height = (): Promise<number> => page.locator('#controls').evaluate((el) => el.scrollHeight);
  const before = await height();
  for (const [value, columns] of [
    ['30', '30 columns'],
    ['160', '160 columns'],
  ] as const) {
    await page.locator('#tape').fill(value);
    await expect(page.locator('#tape-value')).toHaveText(columns);
    await expect(page.locator('#tape')).toHaveAttribute('aria-valuetext', columns);
    expect(await height()).toBe(before);
  }
});

test('keeps a smaller banner in view that never covers the focused control', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page.getByLabel('Pin magnifier').check();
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
  const before = await pageHeight();

  // Going backwards, controls come in from under the banner.
  await page.getByRole('radio', { name: 'Low, like Golly' }).focus();
  for (let i = 0; i < 12; i++) {
    const focused = await page.evaluate(() => ({
      id: document.activeElement?.id ?? '',
      top: (
        document.activeElement?.closest('label') ?? document.activeElement
      )?.getBoundingClientRect().top,
    }));
    const { bottom } = await measure();
    expect(focused.top, `stop ${String(i)}, ${focused.id}`).toBeGreaterThanOrEqual(bottom);
    await page.keyboard.press('Shift+Tab');
  }

  await page.locator('#tape').evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
  });
  await expect.poll(async () => (await measure()).top).toBeGreaterThanOrEqual(0);
  const { x, y, bottom } = await measure();
  expect(x).toBeCloseTo(0.5, 1);
  expect(y).toBeCloseTo(0.5, 1);
  expect(bottom).toBeLessThan((page.viewportSize()?.height ?? 0) / 4);
  expect(await pageHeight()).toBe(before);
});

test('leads from the banner to how it works and keeps the settings', async ({ page }) => {
  await page.goto('/#text=Hi&crop=tape');
  const before = page.url();
  await page.getByRole('button', { name: 'How it works' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeInViewport();
  expect(page.url()).toBe(before);
  const picture = page.getByRole('img', { name: 'The machine for one row of pixels' });
  for (const part of ['Loop', 'Copier', 'Launcher', 'Spaceships', 'Eater']) {
    await expect(picture.getByText(part, { exact: true })).toBeVisible();
  }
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
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue('Hi');
  await expect(page.locator('#banner')).toBeFocused();
  await expect(page).toHaveURL(/#text=Hi$/);
  await page.getByRole('radio', { name: 'Bold' }).check();
  await expect(page).toHaveURL(/#text=Hi&type=bold$/);

  const open = page.getByRole('link', { name: 'Open banner' });
  await open.press('Enter');
  await expect(page).toHaveURL(/type=bold&view=banner$/);
  await expect(page.locator('#banner')).toBeFocused();
  await expect(open).toBeHidden();
  await page.goBack();
  await expect(open).toBeFocused();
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
      const at = 5 * devicePixelRatio;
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
