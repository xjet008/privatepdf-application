import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import AxeBuilder from '@axe-core/playwright';
import { productionTools } from '../../lib/platform/registry';
async function open(page: Page, name: string) {
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .locator('.tool-open')
    .click();
}
async function file(page: Page, name: string, buffer: Buffer, mimeType = 'text/plain') {
  await page
    .getByLabel('Open workspace files', { exact: true })
    .setInputFiles({ name, mimeType, buffer });
}
async function png(page: Page) {
  return Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 120;
      const x = c.getContext('2d')!;
      x.fillStyle = '#f00';
      x.fillRect(0, 0, 160, 120);
      x.fillStyle = '#00f';
      x.fillRect(80, 0, 80, 120);
      return c.toDataURL('image/png').split(',')[1];
    }),
    'base64',
  );
}
async function download(page: Page) {
  const promise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).last().click();
  return fs.readFile((await (await promise).path())!);
}
test.beforeEach(async ({ page }) => {
  await page.goto('/');
});
test('file tray persists across tools and outputs chain without another file picker', async ({
  page,
}) => {
  await file(page, 'words.txt', Buffer.from('hello  \r\n\r\n\r\nworld'));
  await open(page, 'Clean text');
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready');
  await page.getByRole('button', { name: 'Continue with results', exact: true }).click();
  await page.getByRole('button', { name: 'Undo result selection', exact: true }).click();
  await expect(page.locator('.tray-file').first().locator('input')).toBeChecked();
  await expect(page.locator('.tray-file').last().locator('input')).not.toBeChecked();
  await page.getByRole('button', { name: 'Redo result selection', exact: true }).click();
  await expect(page.locator('.tray-file').last().locator('input')).toBeChecked();
  await page.getByRole('button', { name: 'Back to all tools' }).click();
  await expect(page.locator('.tray-file')).toHaveCount(2);
  await open(page, 'Change text case');
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  expect((await download(page)).toString()).toBe('HELLO\n\nWORLD');
  await page.reload();
  await expect(page.locator('.tray-file')).toHaveCount(0);
});
test('saved workflow transforms in order, reloads settings and never stores content', async ({
  page,
}) => {
  await file(page, 'words.txt', Buffer.from('beta  \r\nalpha\r\nalpha'));
  await page.getByRole('button', { name: 'Workflows', exact: true }).click();
  await page.getByLabel('Workflow name').fill('Clean sorted text');
  for (const name of ['Clean text', 'Remove duplicate lines', 'Sort lines']) {
    await page.getByLabel('Add operation').selectOption({ label: name });
    await page.getByRole('button', { name: 'Add step', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Save workflow locally' }).click();
  await page.getByRole('button', { name: 'Run workflow', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Workflow complete');
  expect((await download(page)).toString()).toBe('alpha\nbeta');
  const stored = await page.evaluate(() => localStorage.getItem('privatepdf-workflows'));
  expect(stored).not.toContain('beta');
  await page.reload();
  await page.getByRole('button', { name: 'Workflows', exact: true }).click();
  await page.getByRole('button', { name: 'Clean sorted text · 3 steps' }).click();
  await expect(page.locator('.workflow-steps > li')).toHaveCount(3);
});
test('image operations use worker encoding and produce decodable output pixels with no external requests', async ({
  page,
}) => {
  test.setTimeout(90000);
  const bad: string[] = [];
  page.on('request', (r) => {
    if (
      r.method() !== 'GET' ||
      (!r.url().startsWith('http://127.0.0.1:3002') &&
        !r.url().startsWith('blob:') &&
        !r.url().startsWith('data:'))
    )
      bad.push(r.url());
  });
  const buffer = await png(page);
  await file(page, 'picture.jpg', buffer, 'image/jpeg');
  await expect(page.locator('.tray-file')).toContainText('image/png');
  const names = [
    'Resize images',
    'Convert images',
    'Compress images',
    'Crop images',
    'Rotate & flip images',
    'Adjust image colors',
    'Redact image region',
    'Add image border',
    'Watermark images',
  ];
  for (const name of names) {
    await open(page, name);
    if (name === 'Convert images')
      await page.getByLabel('Output format', { exact: true }).selectOption('webp');
    if (name === 'Redact image region')
      await page.getByLabel('Output format', { exact: true }).selectOption('png');
    await page.getByRole('button', { name: 'Process files', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('1 result ready');
    const result = await download(page);
    const info = await page.evaluate(async (base64) => {
      const blob = await (await fetch(`data:application/octet-stream;base64,${base64}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const x = c.getContext('2d')!;
      x.drawImage(bitmap, 0, 0);
      const pixel = Array.from(x.getImageData(20, 20, 1, 1).data);
      const dimensions = [bitmap.width, bitmap.height];
      bitmap.close();
      return { pixel, dimensions };
    }, result.toString('base64'));
    if (name === 'Crop images') expect(info.dimensions).toEqual([100, 100]);
    if (name === 'Add image border') expect(info.dimensions).toEqual([208, 168]);
    if (name === 'Redact image region') expect(info.pixel).toEqual([0, 0, 0, 255]);
    await page.getByRole('button', { name: 'Back to all tools' }).click();
  }
  expect(bad).toEqual([]);
});
test('partial batch failures preserve valid results and cancellation leaves UI usable', async ({
  page,
}) => {
  await page.getByLabel('Open workspace files', { exact: true }).setInputFiles([
    { name: 'good.json', mimeType: 'application/json', buffer: Buffer.from('{"x":1}') },
    { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{broken') },
  ]);
  await open(page, 'Format JSON');
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready');
  await expect(page.locator('.job-queue')).toContainText('Failed');
  expect(JSON.parse((await download(page)).toString())).toEqual({ x: 1 });
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel job', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Process files', exact: true })).toBeEnabled();
  await expect(page.getByRole('status')).toContainText('cancelled');
});
test('same-named files keep independent batch status and retry only failures', async ({ page }) => {
  await page.getByLabel('Open workspace files', { exact: true }).setInputFiles([
    { name: 'data.json', mimeType: 'application/json', buffer: Buffer.from('{"ok":true}') },
    { name: 'data.json', mimeType: 'application/json', buffer: Buffer.from('{broken') },
  ]);
  await open(page, 'Format JSON');
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready', { timeout: 20000 });
  await expect(page.locator('.job-queue li').first()).toContainText('Completed');
  await expect(page.locator('.job-queue li').last()).toContainText('Failed');
  await page.getByRole('button', { name: 'Retry failed files' }).click();
  await expect(page.locator('.job-queue li')).toHaveCount(1);
  await expect(page.locator('.job-queue li')).toContainText('Failed');
  await expect(page.getByRole('link', { name: 'Download', exact: true })).toHaveCount(1);
});
test('Office extraction reads paragraphs and embedded media without rendering active XML', async ({
  page,
}) => {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types/>');
  zip.file(
    'word/document.xml',
    '<w:document xmlns:w="urn:test"><w:body><w:p><w:r><w:t>Example contract</w:t></w:r></w:p></w:body></w:document>',
  );
  zip.file(
    'docProps/core.xml',
    '<cp:coreProperties xmlns:cp="urn:core"><title>Safe</title></cp:coreProperties>',
  );
  zip.file('word/media/image1.png', await png(page));
  await file(
    page,
    'contract.docx',
    await zip.generateAsync({ type: 'nodebuffer' }),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  for (const [name, contains] of [
    ['Extract Office text', 'Example contract'],
    ['Inspect Office properties', 'Safe'],
    ['Extract Office images', ''],
  ]) {
    await open(page, name);
    await page.getByRole('button', { name: 'Process files', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('1 result ready');
    const bytes = await download(page);
    if (contains) expect(bytes.toString()).toContain(contains);
    else expect(bytes[0]).toBe(137);
    await page.getByRole('button', { name: 'Back to all tools' }).click();
  }
});
test('local English OCR recognizes an image and produces a searchable PDF', async ({ page }) => {
  test.setTimeout(120000);
  const network: string[] = [];
  page.on('request', (r) => {
    if (
      r.method() !== 'GET' ||
      (!r.url().startsWith('http://127.0.0.1:3002') &&
        !r.url().startsWith('blob:') &&
        !r.url().startsWith('data:'))
    )
      network.push(r.url());
  });
  const buffer = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 1000;
      c.height = 220;
      const x = c.getContext('2d')!;
      x.fillStyle = 'white';
      x.fillRect(0, 0, 1000, 220);
      x.font = '60px Arial';
      x.fillStyle = 'black';
      x.fillText('PRIVATE CONTRACT 2026', 40, 120);
      return c.toDataURL().split(',')[1];
    }),
    'base64',
  );
  await file(page, 'scan.png', buffer, 'image/png');
  await open(page, 'Recognize text (OCR)');
  await page.getByLabel('Enable local English OCR assets (about 7 MB)').check();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready', { timeout: 90000 });
  expect((await download(page)).toString()).toContain('PRIVATE CONTRACT');
  await page.getByRole('button', { name: 'Back to all tools' }).click();
  await open(page, 'Make searchable PDF');
  await page.getByLabel('Enable local English OCR assets (about 7 MB)').check();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready', { timeout: 90000 });
  const bytes = await download(page);
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  await page.getByRole('button', { name: 'Continue with results', exact: true }).click();
  await page.getByRole('button', { name: 'Back to all tools' }).click();
  await open(page, 'Extract text');
  await page.getByRole('button', { name: 'Process documents' }).click();
  await expect(page.getByText('Your documents are ready.')).toBeVisible();
  await page.getByText('View report or extracted text').click();
  await expect(page.locator('.results pre')).toContainText('PRIVATE');
  expect(network).toEqual([]);
});
test('metadata cleanup and copyright survive JPEG decoding; raw pixels remain identical', async ({
  page,
}) => {
  const jpeg = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 120;
      c.height = 80;
      c.getContext('2d')!.fillRect(0, 0, 120, 80);
      return c.toDataURL('image/jpeg').split(',')[1];
    }),
    'base64',
  );
  await file(page, 'photo.jpg', jpeg, 'image/jpeg');
  await open(page, 'Set JPEG copyright');
  await page.getByLabel('Copyright', { exact: true }).fill('Copyright Example');
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready');
  expect((await download(page)).toString()).toContain('Copyright Example');
  await page.getByRole('button', { name: 'Continue with results', exact: true }).click();
  await page.getByRole('button', { name: 'Back to all tools' }).click();
  await open(page, 'Clean image metadata');
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready');
  expect(await download(page)).toEqual(jpeg);
});
test('mobile workflow editor and privacy center remain accessible within viewport', async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Workflows', exact: true }).click();
  await page.getByLabel('Add operation').selectOption('image-resize');
  await page.getByRole('button', { name: 'Add step', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.getByRole('button', { name: 'Privacy center', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Privacy center', exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
});
