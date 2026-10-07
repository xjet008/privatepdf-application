# PrivatePDF 2.0

A classic paper-and-ink PDF workspace for consumers and small businesses. The Next.js website now processes documents in the browser, with 23 functional tools, previews, batch jobs, favorites, search, light/dark themes, and mobile layouts. A separate local Python toolkit retains specialist PDF operations.

## Web tools

| Collection  | Tools                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| Organize    | Merge, split by chunk size, lossless object optimization, extract pages, remove pages, reorder/duplicate pages, rotate |
| Convert     | PNG/JPEG to PDF, PDF pages to PNG/JPEG ZIP, selectable text extraction, text-only Word export, paginated text to PDF   |
| Edit & sign | Diagonal watermarks, signature images, page numbers, A4/Letter resizing                                                |
| Business    | AcroForm filling, form flattening, continuous Bates numbering across batch files, invoice builder                      |
| Inspect     | Info/XMP metadata removal or editing, document reports with SHA-256 fingerprints, page text comparison                 |

Invoices include business/customer details, issue/due dates, item quantities and prices, currency, tax, notes, and cent-based totals. Long invoices paginate automatically. Form filling supports standard text fields, checkboxes, dropdowns, and single-choice option lists; unsupported fields are preserved.

## Run the website

Use Node.js 24 and npm. `package-lock.json` is the canonical lockfile.

```sh
npm ci
npm run dev
```

Open the printed localhost URL. Both `/` and `/app` open the browser workspace. The installation script copies the matching PDF.js worker, CMaps, fonts, WASM, and license to `public/pdfjs/`; these generated files are ignored by Git. No Google Fonts or third-party asset CDN is required.

```sh
npm run build
npm start
```

`vercel.json` now uses the standard Next.js deployment. The Python toolkit is no longer exposed as a hosted `/app` upload service. Existing hosting integrations may deploy when `main` is merged; review the branch before merging.

## Privacy and behavior

- File contents are read with browser APIs and processed in memory. There is no document upload endpoint, analytics SDK, authentication service, or cloud storage.
- Only favorite tool IDs and theme preferences enter localStorage. Documents, signatures, invoice data, and session activity do not.
- Originals are not overwritten. Download generated outputs individually or in a ZIP; duplicate output names are indexed to avoid replacement.
- Batches allow up to 30 files and 100 MB combined. Large rendered pages have a pixel limit. Use the local Python toolkit for larger jobs.
- Loading the website and new processing modules requires app assets from the host. This is local file processing, not a guaranteed offline-installable PWA. After loading a tool's assets, document processing requires no upload.
- SHA-256 is a fingerprint, not proof of authenticity. Privacy depends on the deployed code and browser environment; extensions and the hosting operator remain outside this app's control.

## Operation limits

- Encrypted PDFs must be unlocked using the Python toolkit before browser editing.
- Browser optimization repacks objects without downsampling images. Some files cannot get smaller; the original bytes are then returned unchanged.
- Text extraction and Word conversion require selectable text. Word export does not preserve layouts, tables, or images. Use local OCR for scans.
- Comparison detects extracted-text changes and added/removed pages, not graphical differences.
- Sign PDF adds an image. It does not create a certificate-backed digital signature or verify a signer's identity. Editing can invalidate existing signatures.
- Page-copy operations and resizing can discard bookmarks, forms, or other document-level structure. Keep originals and review outputs.
- Metadata removal clears Info/XMP only. It does not redact text, remove attachments, or sanitize active content.
- PDF-generated text uses standard Latin fonts; other scripts require image content or a future embedded-font implementation. XFA forms and certificate signatures are unsupported.
- Invoice currencies currently use two decimal places. Review tax and payment details before issuing an invoice. Team accounts, billing, shared storage, compliance certification, and cloud collaboration are not implemented.

## Local Python toolkit

Python 3.12 is recommended. From the repository root:

```sh
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r privatepdf/requirements.txt
streamlit run privatepdf/app.py --server.address 127.0.0.1
```

This retains password protection/unlocking, permanent keyword/area redaction, sanitization, table/image extraction, Office conversion, OCR, and other original tools. See [the local toolkit guide](privatepdf/README.md) for optional OCR setup and conversion limits. The web app does not call this Python service. If Streamlit is hosted remotely, uploads are processed on that server rather than the user's device.

## Validation

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
pip install pytest
python -m pytest tests/test_pdf_utils.py -q
```

`npm run typecheck` is also available after Next.js has generated route types. To use installed Edge instead of downloaded Chromium, set `PLAYWRIGHT_EXECUTABLE_PATH` to its executable path. Browser tests start a production server on port 3002. CI builds and runs the web and Python suites separately.

Tests inspect actual downloads, form values, document page counts, archive contents, fingerprint hashes, invoice arithmetic, permissions, image decoding, sanitization, and long-document pagination. Browser coverage includes local processing with no upload requests, mobile overflow, themes, help, and automated accessibility scans. OCR model execution and LibreOffice conversion are optional integrations and are not covered by the core suite.

## Maintenance

Tool definitions live in `lib/catalog.ts`; PDF mutations and business-document generation in `lib/pdf-engine.ts`; rendering and text extraction in `lib/pdf-renderer.ts`; the UI in `app/_components/Workspace.tsx`. All PDF.js versions and assets must match. Review third-party dependency licenses, including the separate Python toolkit's PyMuPDF license, before distributing a commercial build.

The original [v0 project](https://v0.app/chat/projects/prj_UaHycwrIanMh3Mdg6gdWVZcdKEQ2) remains available for repository maintenance.
