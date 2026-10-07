# PrivatePDF 3.1

A classic paper-and-ink **local file workspace** for consumers and businesses. Open files once, select compatible tools, review outputs, then continue using them without another upload. The registry generates the actual tool count; see [TOOL_CATALOG.md](TOOL_CATALOG.md) for supported and planned capabilities.

The original 23 PDF tools remain. New shared engines add image transforms and metadata cleanup, text/CSV/JSON, checksums and archives, Office text/properties/media extraction, local English OCR/searchable PDFs/raster redaction, audio-to-WAV operations and video frame export. A persistent session tray, cancellable workers, sequential batch queue with partial success/retry, saved workflows, privacy center and opt-in app caching connect them. No backend processes user files.

Version 3.1 adds 24 operations for **94 implemented tools**: a visual page organizer, a fillable form designer, cropping, N-up and booklet layouts, blank-page creation/insertion, text/image/link overlays, headers/footers, stamps, highlights, link reports, annotation cleanup, word counts, PDF-to-JSON/Markdown/HTML, Markdown/CSV/JSON-to-PDF, scanned-page compression and grayscale PDF. PDF image export also supports verified WebP encoding. Four editable workflow presets cover PDF sharing, folded booklets, CSV reports and smaller photos. See [reference-site upgrade](REFERENCE_SITE_UPGRADE.md) for scope and limitations.

See [format support](FORMAT_SUPPORT_MATRIX.md), [metadata support](METADATA_SUPPORT_MATRIX.md), [privacy model](PRIVACY_MODEL.md), [media architecture](MEDIA_ENGINE_ARCHITECTURE.md) and [roadmap](IMPLEMENTATION_ROADMAP.md). Unsupported formats, advanced codecs and exact Office rendering are not advertised as available. The 500+ vision is an eventual architecture target.

## Use the workspace

1. Open files/folder, drop files into the tray or paste an image/text outside an input.
2. Select files in the tray; each tool uses compatible selected files.
3. Configure and process locally. Batch failures retain successful outputs. Cancel worker jobs and retry failed inputs.
4. Review/download outputs or choose **Continue with results** to use them in the next tool.
5. **Workflows** runs ordered operations; save settings explicitly in the browser. File contents are not saved.
6. **Import URL** analyzes a direct CORS-permitted file before downloading it on request. No provider scraping/proxy.
7. **Privacy center** clears files/settings/caches and enables optional offline asset caching. Engines need their assets cached; OCR assets are not currently in the offline whitelist.

English OCR requires enabling about 7 MB of local model/WASM assets per tool. OCR redaction creates raster pages without source objects or hidden text; review every page because recognition can miss names. It is not an automatic guarantee of sensitive-data discovery.

## Web tools

| Collection  | Tools                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------- |
| Organize    | Merge, split by chunk size, lossless object optimization, extract pages, remove pages, reorder/duplicate pages, rotate    |
| Convert     | PNG/JPEG to PDF, PDF pages to PNG/JPEG/WebP ZIP, selectable text extraction, text-only Word export, paginated text to PDF |
| Edit & sign | Diagonal watermarks, signature images, page numbers, A4/Letter resizing                                                   |
| Business    | AcroForm filling, form flattening, continuous Bates numbering across batch files, invoice builder                         |
| Inspect     | Info/XMP metadata removal or editing, document reports with SHA-256 fingerprints, page text comparison                    |

Invoices include business/customer details, issue/due dates, item quantities and prices, currency, tax, notes, and cent-based totals. Long invoices paginate automatically. Form filling supports standard text fields, checkboxes, dropdowns, and single-choice option lists; unsupported fields are preserved.

## Run the website

Use Node.js 24 and npm. `package-lock.json` is the canonical lockfile.

```sh
npm ci
npm run dev
```

Open the printed localhost URL. Both `/` and `/app` open the browser workspace. Installation copies matching PDF.js assets to `public/pdfjs/` and Tesseract worker/core/English model assets to `public/ocr/`. Generated assets are ignored by Git and recreated by npm ci. OCR assets are not loaded at startup. No Google Fonts or third-party asset CDN is required.

```sh
npm run build
npm start
```

`vercel.json` now uses the standard Next.js deployment. The Python toolkit is no longer exposed as a hosted `/app` upload service. Existing hosting integrations may deploy when `main` is merged; review the branch before merging.

## Privacy and behavior

- File contents are read with browser APIs and processed in memory. There is no document upload endpoint, analytics SDK, authentication service, or cloud storage.
- Favorite tool IDs, theme and explicitly saved workflow settings enter localStorage. Documents, signatures, invoice data and PDF session activity do not. Workflow settings can contain text you intentionally save.
- Originals are not overwritten. Download generated outputs individually or in a ZIP; duplicate output names are indexed to avoid replacement.
- The tray accepts up to 1,000 file references. PDF operations have a 100 MB combined input budget; grouped utilities have 200 MB. Images/pages are capped at 24 megapixels. Text input is 20 MB. Audio input is 30 MB and ten minutes. Mobile devices may require smaller jobs.
- App assets load from the host. Optional service-worker caching supports previously loaded shell/engines; it does not cache user content or guarantee all tools offline. Browser processing requires no document upload.
- SHA-256 is a fingerprint, not proof of authenticity. Privacy depends on the deployed code and browser environment; extensions and the hosting operator remain outside this app's control.

## Operation limits

- Encrypted PDFs must be unlocked using the Python toolkit before browser editing.
- Browser optimization repacks objects without downsampling images. Some files cannot get smaller; the original bytes are then returned unchanged.
- Scanned-page compression is a separate consent-based JPEG raster tool. Grayscale also rasterizes. Both discard selectable text, interactive fields, links, attachments and certified signatures. If compression of the complete naturally ordered document does not get smaller, it returns the original bytes unchanged.
- Crop changes the visible CropBox; hidden content remains. Highlights and overlays do not redact. The organizer copies pages and can drop document-level forms/bookmarks; flatten filled forms before making a print layout.
- New form creation supports text, checkbox and dropdown fields on upright pages. Position fields in points from the visible page’s top-left corner. XFA, radio groups, automatic detection and drag-to-place field previews are not implemented.
- PDF-to-HTML/Markdown/JSON exports selectable text, not a reconstructed document layout. HTML is escaped and contains no scripts or remote resources. Markdown-to-PDF renders a documented basic subset; image/HTML/table layouts are not supported. CSV/JSON/Markdown PDF reports accept at most 1 MB source and 500 output pages.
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

Tests inspect actual downloads, form values, document page counts, archive contents, fingerprint hashes, invoice arithmetic, permissions, image decoding, sanitization, and long-document pagination. Browser coverage includes local processing with no upload requests, mobile overflow, themes, help, and automated accessibility scans. The browser suite executes the local English OCR model, verifies searchable output, and checks engine downloads. Optional Python OCR and LibreOffice conversion remain separate and unverified integrations.

## Maintenance

Tool definitions live in `lib/catalog.ts`; PDF mutations and business-document generation in `lib/pdf-engine.ts`; rendering and text extraction in `lib/pdf-renderer.ts`; the UI in `app/_components/Workspace.tsx`. All PDF.js versions and assets must match. Review third-party dependency licenses, including the separate Python toolkit's PyMuPDF license, before distributing a commercial build.

The original [v0 project](https://v0.app/chat/projects/prj_UaHycwrIanMh3Mdg6gdWVZcdKEQ2) remains available for repository maintenance.
