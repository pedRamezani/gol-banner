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

test('places one stone where the pointer is', async ({ page, isMobile }) => {
  await page.goto('/');
  await ready(page);
  const board = page.locator('#board');
  const position = { x: 4, y: 4 };
  await (isMobile ? board.tap({ position }) : board.click({ position }));
  await expect(page).toHaveURL(/pixels=/);
});

test('pauses and seeks', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page.locator('#seek').fill('0');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(page.locator('#readout')).toContainText('Generation 0 of');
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
  await page.locator('#seek').fill('120');
  const start = await position();
  expect(start.at).toBeGreaterThan(1000);

  for (const speed of ['Slow', 'Fast']) {
    await choose(speed);
    const { at, loop } = await position();
    expect(loop).toBe(start.loop);
    // The nearest frame is at most half a step away.
    expect(Math.abs(at - start.at)).toBeLessThanOrEqual(46);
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
