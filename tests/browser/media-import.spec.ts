import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { encodeWav } from '../../lib/engines/media';
test.beforeEach(async ({ page }) => {
  await page.goto('/');
});
test('video frame export decodes a local WebM fixture and returns a PNG', async ({ page }) => {
  const source = await fs.readFile('tests/fixtures/2x2-green.webm');
  await page
    .getByLabel('Open workspace files', { exact: true })
    .setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: source });
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name: 'Extract video frame', exact: true }) })
    .locator('.tool-open')
    .click();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready');
  const ready = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).click();
  const bytes = await fs.readFile((await (await ready).path())!);
  expect(bytes[0]).toBe(137);
  expect(bytes.readUInt32BE(16)).toBe(2);
  expect(bytes.readUInt32BE(20)).toBe(2);
  const pixel = await page.evaluate(async (base64) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const c = new OffscreenCanvas(2, 2),
      x = c.getContext('2d')!;
    x.drawImage(bitmap, 0, 0);
    const p = Array.from(x.getImageData(0, 0, 1, 1).data);
    bitmap.close();
    return p;
  }, bytes.toString('base64'));
  expect(pixel[1]).toBeGreaterThan(80);
  expect(pixel[0]).toBeLessThan(30);
  expect(pixel[2]).toBeLessThan(30);
});
test('audio trim and volume export actual PCM WAV with correct duration and gain', async ({
  page,
}) => {
  const samples = new Float32Array(8000);
  for (let i = 0; i < samples.length; i++)
    samples[i] = 0.5 * Math.sin((i * 2 * Math.PI * 400) / 8000);
  const input = encodeWav([samples], 8000);
  await page
    .getByLabel('Open workspace files', { exact: true })
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: Buffer.from(input) });
  for (const name of ['Trim audio to WAV', 'Adjust audio volume']) {
    await page
      .locator('.tool-card')
      .filter({ has: page.getByRole('heading', { name, exact: true }) })
      .locator('.tool-open')
      .click();
    if (name === 'Trim audio to WAV') {
      await page.getByLabel('Start (seconds)', { exact: true }).fill('0.1');
      await page.getByLabel('End (0 = end)', { exact: true }).fill('0.3');
    } else await page.getByLabel('Gain %').fill('50');
    await page.getByRole('button', { name: 'Process files', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('1 result ready');
    const ready = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download', exact: true }).click();
    const bytes = await fs.readFile((await (await ready).path())!);
    expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
    const rate = bytes.readUInt32LE(24),
      channels = bytes.readUInt16LE(22),
      duration = (bytes.length - 44) / 2 / channels / rate;
    if (name === 'Trim audio to WAV') expect(duration).toBeCloseTo(0.2, 2);
    else {
      let peak = 0;
      for (let i = 44; i < bytes.length; i += 2)
        peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)));
      expect(peak).toBeGreaterThan(7900);
      expect(peak).toBeLessThan(9000);
    }
    await page.getByRole('button', { name: 'Back to all tools' }).click();
  }
});
test('direct public import analyzes headers before fetching and reuses imported CSV', async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route('https://public.example.test/report.csv', async (route) => {
    requests.push(route.request().method());
    await route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'content-type': 'text/csv',
        'content-length': '15',
      },
      body: route.request().method() === 'HEAD' ? '' : 'name,value\na,1\n',
    });
  });
  await page.getByRole('button', { name: 'Import URL', exact: true }).click();
  await page.getByLabel('Direct file URL').fill('https://public.example.test/report.csv');
  await page.getByRole('button', { name: 'Analyze URL', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Import into workspace' })).toBeVisible();
  expect(requests).toEqual(['HEAD']);
  await page.getByRole('button', { name: 'Import into workspace' }).click();
  await expect(page.locator('.tray-file')).toContainText('report.csv');
  expect(requests).toEqual(['HEAD', 'GET']);
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name: 'CSV to JSON', exact: true }) })
    .locator('.tool-open')
    .click();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready');
  await page.getByText('View result details').click();
  await expect(page.locator('.results pre')).toContainText('"name": "a"');
});
test('raster OCR redaction removes matching source text and metadata', async ({ page }) => {
  test.setTimeout(120000);
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([700, 220]);
  sheet.drawText('SECRET CLIENT 2026', { x: 40, y: 110, size: 44 });
  doc.setAuthor('Sensitive Author');
  await page.getByLabel('Open workspace files', { exact: true }).setInputFiles({
    name: 'private.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  });
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name: 'Redact text in scans', exact: true }) })
    .locator('.tool-open')
    .click();
  await page.getByLabel('Sensitive word or phrase').fill('SECRET');
  await page.getByLabel('Enable local English OCR assets (about 7 MB)').check();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready', { timeout: 90000 });
  await page.getByText('View result details').click();
  await expect(page.locator('.results pre')).toContainText('1 OCR matches');
  const ready = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download', exact: true }).click();
  const bytes = await fs.readFile((await (await ready).path())!);
  const rebuilt = await PDFDocument.load(bytes);
  expect(rebuilt.getAuthor()).toBeUndefined();
  expect(rebuilt.getPageCount()).toBe(1);
  await page.getByRole('button', { name: 'Continue with results', exact: true }).click();
  await page.getByRole('button', { name: 'Back to all tools' }).click();
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name: 'Recognize text (OCR)', exact: true }) })
    .locator('.tool-open')
    .click();
  await page.getByLabel('Enable local English OCR assets (about 7 MB)').check();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 result ready', { timeout: 90000 });
  await page.getByText('View result details').click();
  await expect(page.locator('.results pre')).toContainText('CLIENT');
  await expect(page.locator('.results pre')).not.toContainText('SECRET');
});
test('privacy center clears both tray files and generated result links', async ({ page }) => {
  await page
    .getByLabel('Open workspace files', { exact: true })
    .setInputFiles({ name: 'file.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await page
    .locator('.tool-card')
    .filter({ has: page.getByRole('heading', { name: 'Clean text', exact: true }) })
    .locator('.tool-open')
    .click();
  await page.getByRole('button', { name: 'Process files', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Download', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Privacy center', exact: true }).click();
  await page.getByRole('button', { name: 'Clear workspace', exact: true }).click();
  await expect(page.locator('.tray-file')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Download', exact: true })).toHaveCount(0);
});

test('clearing the workspace cancels an unfinished file read', async ({ page }) => {
  await page.evaluate(() => {
    const state = window as typeof window & {
      privatePdfReadWaiting?: boolean;
      privatePdfRelease?: () => Promise<void>;
    };
    const original = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function () {
      state.privatePdfReadWaiting = true;
      const blob = this;
      return new Promise<ArrayBuffer>((resolve) => {
        state.privatePdfRelease = async () => {
          Blob.prototype.arrayBuffer = original;
          resolve(await original.call(blob));
        };
      });
    };
  });
  await page.getByLabel('Open workspace files', { exact: true }).setInputFiles({
    name: 'private-note.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('private contents'),
  });
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as typeof window & { privatePdfReadWaiting?: boolean }).privatePdfReadWaiting,
      ),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Privacy center', exact: true }).click();
  await page.getByRole('button', { name: 'Clear workspace', exact: true }).click();
  await page.evaluate(async () => {
    await (window as typeof window & { privatePdfRelease?: () => Promise<void> })
      .privatePdfRelease!();
  });
  await expect(page.locator('.file-tray').getByRole('alert')).toContainText(
    'File import cancelled',
  );
  await expect(page.locator('.file-tray')).toContainText('0 files');
  await expect(page.locator('.tray-file')).toHaveCount(0);
});

test('clearing the workspace cancels a public URL download before it enters the tray', async ({
  page,
}) => {
  let downloading = false;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('https://public.example.test/pending.csv', async (route) => {
    if (route.request().method() === 'GET') {
      downloading = true;
      await gate;
    }
    await route
      .fulfill({
        status: 200,
        headers: {
          'access-control-allow-origin': '*',
          'content-type': 'text/csv',
          'content-length': '15',
        },
        body: route.request().method() === 'HEAD' ? '' : 'name,value\na,1\n',
      })
      .catch(() => {});
  });
  await page.getByRole('button', { name: 'Import URL', exact: true }).click();
  await page.getByLabel('Direct file URL').fill('https://public.example.test/pending.csv');
  await page.getByRole('button', { name: 'Analyze URL', exact: true }).click();
  await page.getByRole('button', { name: 'Import into workspace' }).click();
  await expect.poll(() => downloading).toBe(true);
  await page.getByRole('button', { name: 'Privacy center', exact: true }).click();
  await page.getByRole('button', { name: 'Clear workspace', exact: true }).click();
  release();
  await page.getByRole('button', { name: 'Import URL', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cancel import', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Direct file URL')).toHaveValue('');
  await expect(page.locator('.tray-file')).toHaveCount(0);
  await expect(page.locator('.file-tray')).toContainText('0 files');
});
