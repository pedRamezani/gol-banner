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

test('announces the colour warning once in a drag, not at every step', async ({ page }) => {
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

  await page.mouse.move(box.x + 1, box.y + box.height - 1);
  await page.mouse.down();
  await page.mouse.move(box.x + 1, box.y + 1, { steps: 30 });
  await expect(warning).not.toBeEmpty();
  await page.mouse.up();
  await expect(warning).toHaveAttribute('data-changes', '1');
});
