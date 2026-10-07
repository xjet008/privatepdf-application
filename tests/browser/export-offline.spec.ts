import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import JSZip from 'jszip';
test.beforeEach(async ({ page }) => {
  await page.goto('/');
});
test('clipboard text enters the tray and a complete batch exports in one ZIP', async ({ page }) => {
  await page.getByRole('button', { name: 'Open files', exact: true }).focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'clipboard note');
    document.body.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(page.locator('.tray-file')).toContainText('clipboard.txt');
  await page
    .getByLabel('Open workspace files', { exact: true })
    .setInputFiles({
      name: 'second.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('second note'),
    });
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name: 'Clean text', exact: true }) })
    .locator('.tool-open')
    .click();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('2 results ready', { timeout: 20000 });
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download all ZIP', exact: true }).click();
  const bytes = await fs.readFile((await (await ready).path())!);
  const zip = await JSZip.loadAsync(bytes);
  const files = Object.values(zip.files).filter((f) => !f.dir);
  expect(files).toHaveLength(2);
  expect(await files[0].async('string')).toBe('clipboard note');
  expect(await files[1].async('string')).toBe('second note');
});
test('opt-in app cache supports a visited local tool offline and excludes files', async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  await page.getByRole('button', { name: 'Privacy center', exact: true }).click();
  await page.getByRole('button', { name: 'Enable offline caching', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Offline caching enabled');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page
    .getByLabel('Open workspace files', { exact: true })
    .setInputFiles({
      name: 'private-source.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('secret contents'),
    });
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name: 'Clean text', exact: true }) })
    .locator('.tool-open')
    .click();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status').last()).toContainText('1 result ready', { timeout: 20000 });
  await page.waitForFunction(async () => {
    const cache = await caches.open('privatepdf-app-v3');
    return !!(await cache.match('/'));
  });
  const keys = await page.evaluate(async () =>
    (await (await caches.open('privatepdf-app-v3')).keys()).map((r) => r.url),
  );
  expect(keys.every((k) => !k.includes('private-source'))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.tray-file')).toHaveCount(0);
  await page
    .getByLabel('Open workspace files', { exact: true })
    .setInputFiles({
      name: 'offline.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('offline note  '),
    });
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name: 'Clean text', exact: true }) })
    .locator('.tool-open')
    .click();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready', { timeout: 20000 });
  await page.getByText('View result details').click();
  await expect(page.locator('.results pre')).toHaveText('offline note');
});
