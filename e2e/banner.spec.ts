import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Page } from '@playwright/test';
import { getPixel, type Bitmap } from '../src/ticker/bitmap';
import { decodeSettings } from '../src/ui/settings';

async function ready(page: Page): Promise<void> {
  await expect(page.locator('#save-gif')).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator('#readout')).toContainText('Generation');
}

async function contents(download: Download): Promise<Buffer> {
  return readFile(await download.path());
}

/** The drawing in the link, or null while the page prints the text. */
function drawing(page: Page): Bitmap | null {
  return decodeSettings(new URL(page.url()).hash).drawing;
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
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await ready(page);
  const box = await boardBox(page);
  await page.mouse.move(box.x + 4, box.y + 4);
  await page.mouse.down();
  await expect(page.locator('#text-help')).toContainText('your own pixels');
  expect((await boardBox(page)).y).toBe(box.y);
  await page.mouse.up();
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
  await ready(page);
  await message.fill('W'.repeat(32));
  await ready(page);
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
