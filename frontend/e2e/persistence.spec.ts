import { readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { installMockApi, openCoilFile, saveCoilFile } from './mock';

test.beforeEach(async ({ page }) => {
  await installMockApi(page);
});

const coil = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          __store: { getState: () => { coil: { primary: unknown; toploads: unknown[] } } };
        }
      ).__store.getState().coil,
  );

/** Autosave writes a moment after an edit; wait until this tab's copy exists. */
const sessionSaved = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => window.sessionStorage.getItem('jstc.session.tab') !== null))
    .toBe(true);

test('a refresh keeps the coil and its results', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('topbar-new').click();
  await page.getByTestId('run').click();
  await expect(page.getByTestId('results-status')).toHaveText('up to date');
  await sessionSaved(page);

  await page.reload();
  await expect(page.getByTestId('coil-canvas')).toBeVisible();
  const restored = await coil(page);
  expect(restored.primary).toBeNull();
  expect(restored.toploads).toHaveLength(0);
  // The results come back without a re-run.
  await expect(page.getByTestId('res-fres')).toHaveText('231 kHz');
  await expect(page.getByTestId('results-status')).toHaveText('up to date');
});

test('a new tab starts from the coil last edited, then goes its own way', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.getByTestId('topbar-new').click();
  await sessionSaved(page);

  const second = await context.newPage();
  await installMockApi(second);
  await second.goto('/');
  expect((await coil(second)).primary).toBeNull();

  // Editing the second tab does not disturb the first, even after a refresh.
  await second.getByTestId('topbar-demo').click();
  await expect
    .poll(() =>
      second.evaluate(() =>
        window.sessionStorage.getItem('jstc.session.tab')?.includes('"primary": {'),
      ),
    )
    .toBe(true);
  await page.reload();
  expect((await coil(page)).primary).toBeNull();
  expect((await coil(second)).primary).not.toBeNull();
});

test('a refresh remembers the name of the open file', async ({ page }) => {
  await page.goto('/');
  const first = await saveCoilFile(page, 'jstc');
  await openCoilFile(page, 'jstc', {
    name: 'workbench coil.jstc',
    mimeType: 'application/json',
    buffer: readFileSync(await first.path()),
  });
  await sessionSaved(page);
  await page.reload();
  const again = await saveCoilFile(page, 'jstc');
  expect(again.suggestedFilename()).toBe('workbench coil.jstc');
});
