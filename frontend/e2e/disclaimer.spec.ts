import { expect, test, type Page } from '@playwright/test';

import { DISCLAIMER_STORAGE_KEY } from '../src/state/aiDisclaimer';
import { installMockApi } from './mock';

// A first visit: the mocked backend, without the disclaimer pre-acknowledged.
test.beforeEach(async ({ page }) => {
  await installMockApi(page, { firstVisit: true });
});

const dialog = (page: Page) => page.getByTestId('ai-disclaimer');
const stored = (page: Page) =>
  page.evaluate((key) => window.localStorage.getItem(key), DISCLAIMER_STORAGE_KEY);

test('shows on a first visit and, once acknowledged, not on the next', async ({ page }) => {
  await page.goto('/');
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText('Happy coiling,');
  await expect(page.getByTestId('ai-disclaimer-remember')).toBeChecked();

  await page.getByTestId('ai-disclaimer-close').click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await stored(page)).not.toBeNull();
  // The app underneath is usable.
  await page.getByTestId('topbar-new').click();

  await page.reload();
  await expect(page.getByTestId('coil-canvas')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test('shows again on the next visit when "don\'t show again" is unticked', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('ai-disclaimer-remember').uncheck();
  await page.getByTestId('ai-disclaimer-close').click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await stored(page)).toBeNull();

  await page.reload();
  await expect(dialog(page)).toBeVisible();
});

// The note must sit wholly on screen, with its button reachable, on anything
// from a small phone to a wide desktop, in either orientation.
const SCREENS = [
  { name: 'small phone', width: 320, height: 568 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'phone, landscape', width: 844, height: 390 },
  { name: 'small phone, landscape', width: 568, height: 320 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'ultrawide', width: 2560, height: 1080 },
];

for (const screen of SCREENS) {
  test(`fits a ${screen.name} screen (${screen.width}x${screen.height})`, async ({ page }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await page.goto('/');
    await expect(dialog(page)).toBeVisible();

    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
    expect(box.y + box.height).toBeLessThanOrEqual(screen.height);

    // The page itself gains no horizontal scroll.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // Title and actions stay in view (only the note itself scrolls), and the
    // end of the note can be scrolled to.
    await expect(page.getByRole('heading', { name: 'AI Use Disclaimer' })).toBeInViewport();
    await expect(page.getByTestId('ai-disclaimer-close')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('ai-disclaimer-remember')).toBeInViewport({ ratio: 1 });
    const signature = dialog(page).getByRole('link', { name: 'Collin' });
    await signature.scrollIntoViewIfNeeded();
    await expect(signature).toBeInViewport({ ratio: 1 });

    await page.getByTestId('ai-disclaimer-close').click();
    await expect(dialog(page)).toHaveCount(0);
  });
}
