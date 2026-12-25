import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { installMockApi } from './mock';

// The store is exposed on window in dev builds (see state/store.ts).
declare global {
  interface Window {
    __store?: {
      getState: () => {
        coil: {
          primary: unknown;
          toploads: { shape: { kind: string } }[];
          secondary: { path: { kind: string; start?: [number, number] } };
        };
      };
    };
  }
}

test.beforeEach(async ({ page }) => {
  await installMockApi(page);
});

test('New coil loads a blank secondary-only coil; Demo restores the example', async ({ page }) => {
  await page.goto('/');
  // The demo boots with a primary and a topload.
  const demoState = await page.evaluate(() => window.__store!.getState().coil);
  expect(demoState.primary).not.toBeNull();
  expect(demoState.toploads.length).toBeGreaterThan(0);

  await page.getByTestId('topbar-new').click();
  const blank = await page.evaluate(() => window.__store!.getState().coil);
  expect(blank.primary).toBeNull();
  expect(blank.toploads).toHaveLength(0);

  await page.getByTestId('topbar-demo').click();
  const demoAgain = await page.evaluate(() => window.__store!.getState().coil);
  expect(demoAgain.primary).not.toBeNull();
});

test('Export then import round-trips the session, restoring outputs without recomputing', async ({
  page,
}) => {
  await page.goto('/');

  // Run so there are outputs to persist.
  await page.getByTestId('run').click();
  await expect(page.getByTestId('res-fres')).toHaveText('231 kHz');
  await expect(page.getByTestId('results-status')).toHaveText('up to date');

  // Export the session to a file.
  await page.getByTestId('topbar-export').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('topbar-export-jstc').click(),
  ]);
  const path = await download.path();
  expect(download.suggestedFilename()).toMatch(/\.jstc$/);
  const saved = JSON.parse(readFileSync(path, 'utf8'));
  expect(saved.format).toBe('jstc-coil');
  expect(saved.analysis).not.toBeNull();

  // Load a blank coil to clear the outputs...
  await page.getByTestId('topbar-new').click();
  await expect(page.getByTestId('results-status')).toHaveText('not run yet');
  await expect(page.getByTestId('res-fres')).toHaveText('—');

  // ...then import the saved file: outputs come back with no re-run.
  await page.getByTestId('topbar-file-input').setInputFiles(path);
  await expect(page.getByTestId('res-fres')).toHaveText('231 kHz');
  await expect(page.getByTestId('results-status')).toHaveText('up to date');
});

test('importing an unreadable file shows a dismissible notice, not a crash', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('topbar-file-input').setInputFiles({
    name: 'junk.jstc',
    mimeType: 'application/json',
    buffer: Buffer.from('this is not json'),
  });
  const notice = page.getByTestId('topbar-notice');
  await expect(notice).toBeVisible();
  // The app is still alive and the editor still there.
  await expect(page.getByTestId('coil-canvas')).toBeVisible();
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
});

// JavaTC's own demo coil, as its load file: a toroid plus a zero-thickness disc.
const JAVATC_DEMO = [
  'units=0',
  'ambient=0',
  's_ws=0',
  's_Al=0',
  'p_ws=1',
  'p_Al=0',
  'p_ribbon=0',
  'temp=68',
  'g_radius=100',
  'w_radius=100',
  'ceil_height=150',
  's_radius1=2.26925',
  's_radius2=2.26925',
  's_height1=23',
  's_height2=44.8085',
  's_turn=895',
  's_wd=24',
  'p_radius1=3.75',
  'p_radius2=7.969',
  'p_height1=23',
  'p_height2=23',
  'p_turn=8.438',
  'p_wd=0.25',
  'p_vwidth=1',
  'p_rthick=0.1',
  'Cp_uF=0.0188',
  'Lead_Length=30',
  'Lead_Diameter=0.2',
  'desired_k=0',
  't.inner=6.25',
  't.outer=21',
  't.height=48.8085',
  'TT=true',
  'TG=false',
  'd.inner=0',
  'd.outer=8.25',
  'd.height=48.8085',
  'DT=true',
  'DG=false',
].join(',\n');

test('importing from JavaTC asks for the disc thickness, then loads the coil', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('topbar-new').click();

  await page.getByTestId('topbar-import').click();
  await expect(page.getByTestId('topbar-import-javatc')).toHaveText('Import From JavaTC');
  await page.keyboard.press('Escape');

  await page.getByTestId('topbar-javatc-file-input').setInputFiles({
    name: 'SavedCoil',
    mimeType: 'text/plain',
    buffer: Buffer.from(JAVATC_DEMO),
  });
  const dialog = page.getByTestId('javatc-import-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Disc 1: inner diameter 0 in, outer diameter 8.25 in');
  const confirm = page.getByTestId('javatc-import-confirm');
  await expect(confirm).toBeDisabled();

  await page.getByTestId('javatc-import-thickness-disc-1').fill('0.0625');
  await confirm.click();
  await expect(dialog).toHaveCount(0);

  const coil = await page.evaluate(() => window.__store!.getState().coil);
  expect(coil.primary).not.toBeNull();
  expect(coil.toploads.map((t) => t.shape.kind)).toEqual(['circle', 'rectangle']);
  expect(coil.secondary.path.start![0]).toBeCloseTo(2.26925 * 0.0254, 9);
  await expect(page.getByTestId('coil-canvas')).toBeVisible();
});

test('exporting a coil JavaTC cannot fully represent confirms what is lost first', async ({
  page,
}) => {
  await page.goto('/');
  // The demo coil maps exactly: it downloads with no confirmation.
  await page.getByTestId('topbar-export').click();
  const [exact] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('topbar-export-javatc').click(),
  ]);
  expect(exact.suggestedFilename()).toBe('coil-javatc.txt');
  expect(readFileSync(await exact.path(), 'utf8')).toContain('t.outer=53.34,'); // SI display units export in cm
  await expect(page.getByTestId('topbar-notice')).toContainText('nothing left out');

  // Bring in a coil with a disc: its solid rectangle has no JavaTC form.
  await page.getByTestId('topbar-javatc-file-input').setInputFiles({
    name: 'SavedCoil',
    mimeType: 'text/plain',
    buffer: Buffer.from(JAVATC_DEMO),
  });
  await page.getByTestId('javatc-import-thickness-disc-1').fill('0.0625');
  await page.getByTestId('javatc-import-confirm').click();

  await page.getByTestId('topbar-export').click();
  await page.getByTestId('topbar-export-javatc').click();
  const losses = page.getByTestId('javatc-export-losses');
  await expect(losses).toContainText('Topload #2 has a shape JavaTC cannot represent exactly');

  // Backing out exports nothing; confirming exports the rest.
  await page.getByTestId('javatc-export-cancel').click();
  await expect(page.getByTestId('javatc-export-dialog')).toHaveCount(0);
  await page.getByTestId('topbar-export').click();
  await page.getByTestId('topbar-export-javatc').click();
  const [lossy] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('javatc-export-confirm').click(),
  ]);
  const text = readFileSync(await lossy.path(), 'utf8');
  expect(text).toContain('t.inner=6.25,');
  expect(text).not.toContain('d.outer');
});
