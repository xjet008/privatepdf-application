import { test, expect, type Page } from '@playwright/test';
import { PDFDocument, PDFDict, PDFName, PDFRawStream, degrees } from 'pdf-lib';
import fs from 'node:fs/promises';
import JSZip from 'jszip';
import AxeBuilder from '@axe-core/playwright';
async function open(page: Page, name: string) {
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .locator('.tool-open')
    .click();
}
async function fixture(count = 3) {
  const d = await PDFDocument.create();
  for (let i = 0; i < count; i++) {
    const p = d.addPage([300 + i * 10, 400]);
    p.drawText(`Hello world page ${i + 1}`, { x: 30, y: 320, size: 16 });
  }
  return Buffer.from(await d.save());
}
async function add(page: Page, buffer: Buffer, name = 'sample.pdf', mimeType = 'application/pdf') {
  await page
    .getByLabel('Open workspace files', { exact: true })
    .setInputFiles({ name, mimeType, buffer });
}
async function run(page: Page) {
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.locator('.editor-panel > [role=status]')).toContainText('1 result ready', {
    timeout: 30000,
  });
}
async function download(page: Page) {
  const promise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).last().click();
  return fs.readFile((await (await promise).path())!);
}
async function back(page: Page) {
  await page.getByRole('button', { name: 'Back to all tools' }).click();
}
async function extractResult(page: Page) {
  await page.getByRole('button', { name: 'Continue with results', exact: true }).click();
  await back(page);
  await open(page, 'Extract text');
  await page.getByRole('button', { name: 'Process documents' }).click();
  await expect(page.getByText('Your documents are ready.')).toBeVisible({ timeout: 30000 });
  return (await download(page)).toString();
}
test.beforeEach(async ({ page }) => {
  await page.goto('/');
});
test('visual organizer exports the displayed order, duplicates and rotations with accessible mobile controls', async ({
  page,
}) => {
  test.setTimeout(90000);
  const network: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET') network.push(r.url());
  });
  await add(page, await fixture());
  await open(page, 'Visual page organizer');
  await expect(page.locator('.page-edit-card')).toHaveCount(3, { timeout: 30000 });
  await expect(page.locator('.page-thumbnail img')).toHaveCount(3, { timeout: 30000 });
  await page.getByRole('button', { name: 'Move output page 3 earlier', exact: true }).click();
  await page.getByRole('button', { name: 'Rotate output page 2', exact: true }).click();
  await page.getByRole('button', { name: 'Duplicate output page 2', exact: true }).click();
  await page.getByRole('button', { name: 'Remove output page 1', exact: true }).click();
  await run(page);
  const d = await PDFDocument.load(await download(page));
  expect(d.getPages().map((p) => [p.getWidth(), p.getRotation().angle])).toEqual([
    [320, 90],
    [320, 90],
    [310, 0],
  ]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
  expect(network).toEqual([]);
});
test('blank document generator works without a file and inserted pages can continue through the tray', async ({
  page,
}) => {
  await open(page, 'Create blank PDF');
  await page.getByLabel('Number of pages', { exact: true }).fill('3');
  await page.getByLabel('Paper size', { exact: true }).selectOption('Letter');
  await run(page);
  expect((await PDFDocument.load(await download(page))).getPageCount()).toBe(3);
  await page.getByRole('button', { name: 'Continue with results', exact: true }).click();
  await back(page);
  await open(page, 'Insert blank pages');
  await page.getByLabel('Blank pages', { exact: true }).fill('2');
  await run(page);
  expect((await PDFDocument.load(await download(page))).getPageCount()).toBe(5);
});
test('form designer creates typed editable fields and preserves default values in downloads', async ({
  page,
}) => {
  test.setTimeout(90000);
  await add(page, await fixture(1));
  await open(page, 'Create fillable PDF');
  await page.getByRole('button', { name: 'Add form field', exact: true }).click();
  await page.getByLabel('Field 1 name', { exact: true }).fill('Customer');
  await page.getByLabel('Field 1 default value', { exact: true }).fill('Jane');
  await page.getByLabel('Field 1 required', { exact: true }).check();
  await page.getByLabel('New field type').selectOption('checkbox');
  await page.getByRole('button', { name: 'Add form field', exact: true }).click();
  await page.getByLabel('Checked by default').check();
  await page.getByLabel('New field type').selectOption('dropdown');
  await page.getByRole('button', { name: 'Add form field', exact: true }).click();
  await page.getByLabel('Field 3 choices', { exact: true }).fill('Personal\nBusiness');
  await page.getByLabel('Field 3 default value', { exact: true }).fill('Business');
  await run(page);
  const d = await PDFDocument.load(await download(page)),
    form = d.getForm();
  expect(form.getTextField('Customer').getText()).toBe('Jane');
  expect(form.getTextField('Customer').isRequired()).toBe(true);
  expect(form.getCheckBox('Field2').isChecked()).toBe(true);
  expect(form.getDropdown('Field3').getSelected()).toEqual(['Business']);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
});
test('booklet and N-up retain selectable page graphics, including rotated input', async ({
  page,
}) => {
  const d = await PDFDocument.load(await fixture(8));
  d.getPage(0).setRotation(degrees(90));
  await add(page, Buffer.from(await d.save()));
  await open(page, 'Booklet print layout');
  await run(page);
  expect((await PDFDocument.load(await download(page))).getPageCount()).toBe(4);
  const text = await extractResult(page);
  expect(text.indexOf('Hello world page 8')).toBeLessThan(text.indexOf('Hello world page 1'));
  expect(text).toContain('Hello world page 7');
});
test('CSV workflow preset creates a deduplicated report and saved settings exclude the document', async ({
  page,
}) => {
  await add(
    page,
    Buffer.from('Name,Amount\n Unique customer , 42 \n Unique customer , 42 \n'),
    'records.csv',
    'text/csv',
  );
  await page.getByRole('button', { name: 'Workflows', exact: true }).click();
  await page.getByLabel('Start from a preset').selectOption('csv-report');
  await page.getByRole('button', { name: 'Load preset', exact: true }).click();
  await expect(page.locator('.workflow-steps > li')).toHaveCount(3);
  await page.getByRole('button', { name: 'Save workflow locally' }).click();
  await page.getByRole('button', { name: 'Run workflow', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Workflow complete', { timeout: 30000 });
  expect((await PDFDocument.load(await download(page))).getPageCount()).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('privatepdf-workflows'))).not.toContain(
    'Unique customer',
  );
});
test('PDF word count and structured text exports contain selected source content and safe HTML', async ({
  page,
}) => {
  const d = await PDFDocument.create();
  d.addPage([300, 400]).drawText('Hello world <script>alert(1)</script>', {
    x: 20,
    y: 300,
    size: 10,
  });
  await add(page, Buffer.from(await d.save()));
  for (const name of [
    'PDF word count',
    'PDF to structured JSON',
    'PDF to Markdown',
    'PDF to safe HTML',
  ]) {
    await open(page, name);
    await run(page);
    const text = (await download(page)).toString();
    if (name === 'PDF word count') {
      const report = JSON.parse(text);
      expect(report.words).toBeGreaterThanOrEqual(2);
      expect(report.selectedPages).toBe(1);
    } else if (name === 'PDF to structured JSON') {
      const p = JSON.parse(text).pages[0];
      expect(p.width).toBe(300);
      expect(p.items[0].text).toContain('Hello world');
    } else if (name === 'PDF to safe HTML') {
      expect(text).toContain('&lt;script&gt;');
      expect(text).not.toContain('<script>');
      expect(text).toContain("default-src 'none'");
    } else expect(text).toContain('## Page 1');
    await back(page);
  }
});
test('image overlay groups two different inputs and real link reports round-trip through the tray', async ({
  page,
}) => {
  const png = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 50;
      c.getContext('2d')!.fillRect(0, 0, 50, 50);
      return c.toDataURL().split(',')[1];
    }),
    'base64',
  );
  await page.getByLabel('Open workspace files', { exact: true }).setInputFiles([
    { name: 'sample.pdf', mimeType: 'application/pdf', buffer: await fixture(1) },
    { name: 'logo.png', mimeType: 'image/png', buffer: png },
  ]);
  await open(page, 'Add image to PDF');
  await run(page);
  const d = await PDFDocument.load(await download(page));
  expect(
    d.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).keys().length,
  ).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Continue with results', exact: true }).click();
  await back(page);
  await open(page, 'Add PDF link');
  await page.getByLabel('Destination URL').fill('https://example.com/business');
  await run(page);
  await page.getByRole('button', { name: 'Continue with results', exact: true }).click();
  await back(page);
  await open(page, 'Extract PDF links');
  await run(page);
  const links = JSON.parse((await download(page)).toString());
  expect(links.count).toBe(1);
  expect(links.links[0].url).toBe('https://example.com/business');
});
test('raster tools enforce consent, compress a noisy scan, and export actual grayscale pixels', async ({
  page,
}) => {
  test.setTimeout(90000);
  const png = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 700;
      const x = c.getContext('2d')!,
        pixels = x.createImageData(700, 700);
      let seed = 7;
      for (let i = 0; i < pixels.data.length; i += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
        pixels.data[i] = seed & 255;
        pixels.data[i + 1] = (seed >>> 8) & 255;
        pixels.data[i + 2] = (seed >>> 16) & 255;
        pixels.data[i + 3] = 255;
      }
      x.putImageData(pixels, 0, 0);
      return c.toDataURL().split(',')[1];
    }),
    'base64',
  );
  const d = await PDFDocument.create(),
    image = await d.embedPng(png),
    p = d.addPage([250, 250]);
  p.drawImage(image, { x: 0, y: 0, width: 250, height: 250 });
  p.drawText('Original selectable text', { x: 20, y: 20, size: 10 });
  const source = Buffer.from(await d.save());
  await add(page, source);
  await open(page, 'Compress scanned PDF');
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.locator('.job-queue')).toContainText('Confirm raster output');
  await page.getByLabel('I accept page pixels replacing text, forms, links and signatures').check();
  await page.getByLabel('Resolution (DPI)').fill('72');
  await run(page);
  expect((await download(page)).length).toBeLessThan(source.length);
  await back(page);
  await open(page, 'Grayscale PDF');
  await page.getByLabel('I accept page pixels replacing text, forms, links and signatures').check();
  await page.getByLabel('Resolution (DPI)').fill('72');
  await run(page);
  const gray = await PDFDocument.load(await download(page)),
    resources = gray.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict),
    stream = resources.lookup(resources.keys()[0]) as PDFRawStream;
  expect(stream).toBeInstanceOf(PDFRawStream);
  const pixel = await page.evaluate(async (b64) => {
    const blob = await (await fetch('data:image/jpeg;base64,' + b64)).blob(),
      bitmap = await createImageBitmap(blob),
      c = new OffscreenCanvas(bitmap.width, bitmap.height),
      x = c.getContext('2d')!;
    x.drawImage(bitmap, 0, 0);
    const p = Array.from(x.getImageData(100, 100, 1, 1).data);
    bitmap.close();
    return p;
  }, Buffer.from(stream.contents).toString('base64'));
  expect(Math.abs(pixel[0] - pixel[1])).toBeLessThanOrEqual(2);
  expect(Math.abs(pixel[1] - pixel[2])).toBeLessThanOrEqual(2);
});
test('PDF page image export writes real decodable WebP files in the ZIP', async ({ page }) => {
  await add(page, await fixture(1));
  await open(page, 'PDF to images');
  await page.getByLabel('Image format').selectOption('webp');
  await page.getByLabel('Resolution', { exact: true }).selectOption('1.5');
  await page.getByRole('button', { name: 'Process documents' }).click();
  await expect(page.getByText('Your documents are ready.')).toBeVisible({ timeout: 30000 });
  const zip = await JSZip.loadAsync(await download(page)),
    entry = zip.file('001_page_0001.webp');
  expect(entry).not.toBeNull();
  const bytes = await entry!.async('nodebuffer');
  expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
  expect(bytes.subarray(8, 12).toString()).toBe('WEBP');
  const size = await page.evaluate(async (base64) => {
    const blob = await (await fetch('data:image/webp;base64,' + base64)).blob(),
      bitmap = await createImageBitmap(blob);
    const dimensions = [bitmap.width, bitmap.height];
    bitmap.close();
    return dimensions;
  }, bytes.toString('base64'));
  expect(size).toEqual([450, 600]);
});
