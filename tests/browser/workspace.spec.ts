import { test, expect, type Page, type Download } from '@playwright/test';
import { PDFDocument, degrees } from 'pdf-lib';
import JSZip from 'jszip';
import fs from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { productionTools } from '../../lib/platform/registry';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
  'base64',
);
async function fixture(count = 3, rotated = false) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < count; i++) {
    const page = doc.addPage([400, 550]);
    page.drawText(`Contract page ${i + 1}`, { x: 40, y: 480, size: 20 });
    if (rotated) page.setRotation(degrees(90));
  }
  return Buffer.from(await doc.save());
}
async function open(page: Page, name: string) {
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .locator('.tool-open')
    .click();
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
}
async function add(page: Page, count = 3) {
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'contract.pdf',
      mimeType: 'application/pdf',
      buffer: await fixture(count),
    });
}
async function run(page: Page) {
  await page.getByRole('button', { name: 'Process documents' }).click();
  await expect(page.getByText('Your documents are ready.')).toBeVisible({ timeout: 20000 });
}
async function bytes(download: Download) {
  const path = await download.path();
  return fs.readFile(path!);
}
test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('classic desktop workspace, search, preferences, and help', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1080 });
  await expect(page.locator('.tool-card')).toHaveCount(productionTools.length);
  await page.screenshot({ path: 'test-results/desktop.png', fullPage: false });
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('textbox', { name: 'Search tools' })).toBeFocused();
  await page.getByRole('textbox', { name: 'Search tools' }).fill('invoice');
  await expect(page.locator('.tool-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Add Invoice builder to favorites' }).click();
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(
    page.getByRole('button', { name: 'Remove Invoice builder from favorites' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Open help' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.screenshot({ path: 'test-results/dark.png', fullPage: true });
});
test('merge generates valid PDF and preview, with no network uploads', async ({ page }) => {
  const requests: string[] = [],
    errors: string[] = [];
  page.on('request', (request) => {
    if (
      request.method() !== 'GET' ||
      (!request.url().startsWith('http://127.0.0.1:3002') &&
        !request.url().startsWith('blob:') &&
        !request.url().startsWith('data:'))
    )
      requests.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page, 'Merge PDF');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: await fixture(2) },
      { name: 'second.pdf', mimeType: 'application/pdf', buffer: await fixture(1) },
    ]);
  await expect(page.locator('.preview-sheet img')).toBeVisible();
  await expect(page.getByText('Page 1 of 2', { exact: true })).toBeVisible();
  await run(page);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).click();
  expect((await PDFDocument.load(await bytes(await download))).getPageCount()).toBe(3);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
  await page.screenshot({ path: 'test-results/merge.png', fullPage: true });
});
test('invalid page ranges surface errors, valid extraction downloads', async ({ page }) => {
  await open(page, 'Extract pages');
  await add(page);
  await page.getByLabel('Pages', { exact: false }).fill('0,9');
  await page.getByRole('button', { name: 'Process documents' }).click();
  await expect(page.locator('.error[role=alert]')).toContainText('between 1 and 3');
  await expect(page.getByRole('link', { name: 'Download', exact: true })).toHaveCount(0);
  await page.getByLabel('Pages', { exact: false }).fill('2-3');
  await run(page);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).click();
  expect((await PDFDocument.load(await bytes(await download))).getPageCount()).toBe(2);
});
test('text export and Word conversion create readable outputs', async ({ page }) => {
  await open(page, 'Extract text');
  await add(page, 2);
  await run(page);
  await page.getByText('View report or extracted text').click();
  await expect(page.locator('pre')).toContainText('Contract page 2');
  await page.getByRole('button', { name: 'Back to all tools' }).click();
  await open(page, 'PDF to Word');
  await expect(page.locator('.tray-file')).toHaveCount(1);
  await run(page);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).click();
  const zip = await JSZip.loadAsync(await bytes(await download));
  expect(await zip.file('word/document.xml')!.async('string')).toContain('Contract page 2');
});
test('page image export contains rendered PNGs in ZIP', async ({ page }) => {
  await open(page, 'PDF to images');
  await add(page, 2);
  await run(page);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).click();
  const zip = await JSZip.loadAsync(await bytes(await download));
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  expect(entries).toHaveLength(2);
  const image = await entries[0].async('uint8array');
  expect(Array.from(image.slice(0, 4))).toEqual([137, 80, 78, 71]);
});
test('PDF comparison reports pages added to the revised document', async ({ page }) => {
  await open(page, 'Compare PDFs');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([
      { name: 'before.pdf', mimeType: 'application/pdf', buffer: await fixture(1) },
      { name: 'after.pdf', mimeType: 'application/pdf', buffer: await fixture(2) },
    ]);
  await run(page);
  await page.getByText('View report or extracted text').click();
  await expect(page.locator('pre')).toContainText('"status": "added"');
});
test('invoice editor validates required fields and calculates totals', async ({ page }) => {
  await open(page, 'Invoice builder');
  await page.getByRole('button', { name: 'Create PDF' }).click();
  await expect(page.locator('.error[role=alert]')).toContainText('Complete the business');
  await page.getByLabel('Your business').fill('Acme Studio\n123 Main Street');
  await page.getByLabel('Bill to').fill('Example Client');
  await page.getByLabel('Item 1', { exact: true }).fill('Consulting');
  await page.getByLabel('Quantity', { exact: true }).fill('2');
  await page.getByLabel('Unit price').fill('125');
  await page.getByLabel('Tax rate').fill('10');
  await expect(page.locator('.invoice-total')).toContainText('275.00');
  await page.getByRole('button', { name: 'Create PDF' }).click();
  await expect(page.getByText('Your documents are ready.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).click();
  expect((await PDFDocument.load(await bytes(await download))).getTitle()).toBe('Invoice INV-001');
  await page.screenshot({ path: 'test-results/invoice.png', fullPage: true });
});
test('PDF form field discovery and filling works', async ({ page }) => {
  const doc = await PDFDocument.create(),
    sheet = doc.addPage();
  doc.getForm().createTextField('Full name').addToPage(sheet);
  await open(page, 'Fill PDF forms');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'form.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await doc.save()),
    });
  await page.getByLabel('Full name', { exact: true }).fill('Alice Example');
  await run(page);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).click();
  const result = await PDFDocument.load(await bytes(await download));
  expect(result.getForm().getTextField('Full name').getText()).toBe('Alice Example');
});
test('mobile workflow stays within the viewport and legacy /app is usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/mobile.png', fullPage: true });
  await open(page, 'Images to PDF');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: png });
  await run(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('Bates numbering continues across multiple files', async ({ page }) => {
  await open(page, 'Bates numbering');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: await fixture(2) },
      { name: 'second.pdf', mimeType: 'application/pdf', buffer: await fixture(1) },
    ]);
  await page.getByLabel('Prefix', { exact: true }).fill('CASE-');
  await page.getByLabel('Starting number').fill('42');
  await run(page);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).nth(1).click();
  const numbered = await bytes(await download);
  await page.getByRole('button', { name: 'Back to all tools' }).click();
  await open(page, 'Extract text');
  for (const box of await page.locator('.tray-file input[type=checkbox]').all())
    await box.uncheck();
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'numbered.pdf', mimeType: 'application/pdf', buffer: numbered });
  await run(page);
  await page.getByText('View report or extracted text').click();
  await expect(page.locator('pre')).toContainText('CASE-000044');
});
test('home, invoice editor, and help pass automated accessibility checks', async ({ page }) => {
  test.setTimeout(120000);
  const check = async () =>
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => ({ target: n.target, issue: n.failureSummary })),
      })),
    ).toEqual([]);
  await check();
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await check();
  await open(page, 'Invoice builder');
  await check();
  await page.getByRole('button', { name: 'Open help' }).click();
  await check();
});
