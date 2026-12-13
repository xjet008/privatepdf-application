export type InputFile = { name: string; bytes: Uint8Array };
export type ResultFile = { name: string; bytes: Uint8Array; mime: string; summary?: string };
export type InvoiceItem = { description: string; quantity: number; price: number };
export type Options = {
  pages: string;
  angle: number;
  chunk: number;
  text: string;
  prefix: string;
  start: number;
  padding: number;
  fontSize: number;
  opacity: number;
  watermarkLayout: 'single' | 'grid-2x2' | 'grid-3x3' | 'diagonal-repeat' | 'header-footer' | 'custom-grid';
  watermarkRows: number;
  watermarkCols: number;
  watermarkAngle: number;
  watermarkFont: 'sans' | 'sans-bold' | 'serif' | 'serif-bold' | 'serif-italic' | 'mono';
  watermarkColor: string;
  watermarkSpacing: number;
  pageSize: 'A4' | 'Letter' | 'Original';
  format: 'png' | 'jpeg' | 'webp';
  scale: number;
  title: string;
  author: string;
  subject: string;
  clearMetadata: boolean;
  position: 'left' | 'center' | 'right';
  numberPlacement: 'bottom' | 'top';
  numberFormat: 'plain' | 'of-total' | 'page-of' | 'dash';
  numberFont: 'sans' | 'sans-bold' | 'serif' | 'serif-bold' | 'mono';
  numberSize: number;
  numberColor: string;
  textTitle: string;
  textFont: 'serif' | 'sans' | 'mono';
  textSize: number;
  textLineHeight: number;
  textMargin: number;
  textPageNumbers: boolean;
  signature?: Uint8Array;
  signaturePage: number;
  signatureScope: 'single' | 'last' | 'all';
  signaturePreset: 'custom' | 'bottom-right' | 'bottom-left' | 'bottom-center' | 'top-right';
  signatureWidth: number;
  signatureX: number;
  signatureY: number;
  signatureCaption: string;
  fields: Record<string, string | boolean>;
  business: string;
  customer: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  tax: number;
  notes: string;
  items: InvoiceItem[];
};
export const defaults: Options = {
  pages: '',
  angle: 90,
  chunk: 1,
  text: 'CONFIDENTIAL',
  prefix: '',
  start: 1,
  padding: 6,
  fontSize: 36,
  opacity: 0.18,
  watermarkLayout: 'single',
  watermarkRows: 3,
  watermarkCols: 2,
  watermarkAngle: 30,
  watermarkFont: 'sans-bold',
  watermarkColor: '#264a40',
  watermarkSpacing: 100,
  pageSize: 'A4',
  format: 'png',
  scale: 1.5,
  title: '',
  author: '',
  subject: '',
  clearMetadata: false,
  position: 'center',
  numberPlacement: 'bottom',
  numberFormat: 'plain',
  numberFont: 'sans',
  numberSize: 10,
  numberColor: '#264a40',
  textTitle: '',
  textFont: 'serif',
  textSize: 12,
  textLineHeight: 1.5,
  textMargin: 54,
  textPageNumbers: true,
  signaturePage: 1,
  signatureScope: 'single',
  signaturePreset: 'bottom-right',
  signatureWidth: 140,
  signatureX: 40,
  signatureY: 40,
  signatureCaption: '',
  fields: {},
  business: '',
  customer: '',
  invoiceNumber: 'INV-001',
  issueDate: '',
  dueDate: '',
  currency: 'USD',
  tax: 0,
  notes: 'Thank you for your business.',
  items: [{ description: '', quantity: 1, price: 0 }],
};

export function invoiceTotals(items: InvoiceItem[], tax: number) {
  if (!items.length || items.length > 100 || !Number.isFinite(tax) || tax < 0 || tax > 100)
    throw new Error('Add 1–100 invoice items and a tax rate between 0 and 100.');
  let cents = 0;
  for (const item of items) {
    if (
      !Number.isFinite(item.price) ||
      !Number.isFinite(item.quantity) ||
      item.price < 0 ||
      item.quantity <= 0
    )
      throw new Error('Invoice quantities must be positive and prices cannot be negative.');
    cents += Math.round(item.quantity * item.price * 100);
  }
  if (!Number.isSafeInteger(cents) || cents > 1e12) throw new Error('Invoice total is too large.');
  const taxCents = Math.round((cents * tax) / 100);
  return { subtotal: cents / 100, tax: taxCents / 100, total: (cents + taxCents) / 100 };
}
