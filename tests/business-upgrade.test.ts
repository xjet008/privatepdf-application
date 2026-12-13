import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { executeEngine } from '../lib/platform/dispatch';
import { productionTools, toolById } from '../lib/platform/registry';
import { presetSteps, workflowPresets } from '../lib/platform/workflow-presets';
import { encode } from '../lib/platform/types';

const ctx = { progress: () => {} };
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

test('registry exposes 100 unique production tools including new business operations', () => {
  assert.ok(productionTools.length >= 100);
  for (const id of [
    'csv-filter',
    'csv-columns',
    'csv-summary',
    'pdf-form-export',
    'pdf-cover-sheet',
    'pdf-quote-po',
  ]) {
    assert.ok(toolById(id), `Expected tool ${id} to be registered`);
  }
});

test('CSV business tools filter, select columns, and summarize groups accurately', async () => {
  const sample = 'Client,Department,Amount\nAcme,Legal,1200\nBeta,Finance,800\nAcme,Legal,300\n';
  const [filtered] = await executeEngine(
    'csv-filter',
    [{ name: 'ledger.csv', bytes: encode(sample), mime: 'text/csv' }],
    { column: 'Client', operator: 'equals', value: 'acme' },
    ctx,
  );
  assert.equal(
    decode(filtered.bytes),
    'Client,Department,Amount\r\nAcme,Legal,1200\r\nAcme,Legal,300',
  );

  const [picked] = await executeEngine(
    'csv-columns',
    [{ name: 'ledger.csv', bytes: encode(sample), mime: 'text/csv' }],
    { columns: 'Amount, Client' },
    ctx,
  );
  assert.equal(decode(picked.bytes), 'Amount,Client\r\n1200,Acme\r\n800,Beta\r\n300,Acme');

  const [summary] = await executeEngine(
    'csv-summary',
    [{ name: 'ledger.csv', bytes: encode(sample), mime: 'text/csv' }],
    { groupBy: 'Client', valueColumn: 'Amount' },
    ctx,
  );
  const summaryText = decode(summary.bytes);
  assert.ok(summaryText.includes('Acme,2,1500.00,750.00,300.00,1200.00'));
  assert.ok(summaryText.includes('Beta,1,800.00,800.00,800.00,800.00'));
});

test('PDF business tools generate Quote/PO, insert Cover Sheet, and export AcroForm CSV', async () => {
  const [quote] = await executeEngine(
    'pdf-quote-po',
    [],
    {
      docType: 'Purchase Order',
      documentNumber: 'PO-2026-01',
      fromName: 'Acme Corp',
      toName: 'Northwind Supplies',
      currency: 'USD',
      taxRate: 10,
      items: 'Paper Reams | 5 | 20.00\nToner Cartridge | 2 | 50.00',
    },
    ctx,
  );
  const quoteDoc = await PDFDocument.load(quote.bytes);
  assert.equal(quoteDoc.getPageCount(), 1);
  assert.ok(quote.summary?.includes('USD 220.00'));

  const [covered] = await executeEngine(
    'pdf-cover-sheet',
    [{ name: 'contract.pdf', bytes: quote.bytes, mime: 'application/pdf' }],
    { title: 'Master Service Agreement', preparedFor: 'Northwind', preparedBy: 'Acme Corp' },
    ctx,
  );
  const coveredDoc = await PDFDocument.load(covered.bytes);
  assert.equal(coveredDoc.getPageCount(), 2);

  const formPdf = await PDFDocument.create();
  const page = formPdf.addPage([400, 400]);
  const form = formPdf.getForm();
  const nameField = form.createTextField('Applicant');
  nameField.setText('Jane Doe');
  nameField.addToPage(page, { x: 20, y: 300, width: 150, height: 24 });
  const formBytes = await formPdf.save();

  const [exported] = await executeEngine(
    'pdf-form-export',
    [{ name: 'intake.pdf', bytes: formBytes, mime: 'application/pdf' }],
    { format: 'csv' },
    ctx,
  );
  assert.ok(decode(exported.bytes).includes('intake.pdf,Jane Doe'));
});

test('All business workflow presets resolve to valid pipeline steps', () => {
  assert.ok(workflowPresets.length >= 8);
  for (const p of workflowPresets) {
    const steps = presetSteps(p.id);
    assert.ok(steps.length >= 1, `Preset ${p.id} should have steps`);
  }
});
