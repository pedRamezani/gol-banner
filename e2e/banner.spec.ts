import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Page } from '@playwright/test';

async function ready(page: Page): Promise<void> {
  await expect(page.locator('#save-gif')).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator('#readout')).toContainText('Generation');
}

async function contents(download: Download): Promise<Buffer> {
  return readFile(await download.path());
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

test('prints a message and saves it as GIF, PNG and RLE', async ({ page }) => {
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
  expect((await contents(rle)).toString()).toContain('rule = B3/S23');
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

test('gives the spacing back after Golly’s banner, unless the slider moved', async ({ page }) => {
  await page.goto('/#gap=10');
  await ready(page);
  const gap = page.locator('#gap');
  const golly = page.getByRole('button', { name: 'Load Golly’s banner' });
  const reset = page.getByRole('button', { name: 'Back to lettering' });
  const undo = page.getByRole('button', { name: 'Undo' });
  await golly.click();
  await golly.click();
  await expect(gap).toHaveValue('4');
  await reset.click();
  await expect(gap).toHaveValue('10');
  await undo.click();
  await expect(gap).toHaveValue('4');
  await page.getByLabel('Message', { exact: true }).fill('Hi');
  await expect(gap).toHaveValue('10');

  await golly.click();
  await gap.fill('15');
  await undo.click();
  await expect(gap).toHaveValue('15');
  await golly.click();
  await gap.fill('17');
  await reset.click();
  await expect(gap).toHaveValue('17');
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

test('pauses and seeks', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page.locator('#seek').fill('0');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(page.locator('#readout')).toContainText('Generation 0 of');
});

test('copes with an empty message and the longest one', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const message = page.getByLabel('Message', { exact: true });
  await message.fill('');
  await expect(page.locator('#text-help')).toContainText('Type something');
  await expect(page.locator('#export-status')).toContainText('Nothing to download');
  await expect(page.locator('#readout')).toContainText('Generation');
  for (const id of ['#save-gif', '#save-png', '#save-rle']) {
    await expect(page.locator(id)).toBeDisabled();
  }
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
  await expect(panel.getByText('Use hex digits')).toBeVisible();
  await hex.fill('#D8B56D');
  await expect(page).toHaveURL(/paper=d8b56d/);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});
