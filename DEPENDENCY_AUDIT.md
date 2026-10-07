# Dependency audit — before engine expansion

| Dependency | Purpose / loading | License / maintenance | Security and resource decision |
|---|---|---|---|
| pdf-lib 1.17 | Existing PDF operations; lazy worker import | MIT; mature, release activity limited | Preserve tested implementation. Does not support encryption or certified signing. Reject encrypted input; no claim of object-level redaction. |
| pdfjs-dist 6.4 | Existing PDF page rendering/text; lazy, own worker | Apache-2.0; Mozilla maintained | Same-origin assets, no actions/scripts executed. Page pixel cap and document teardown. |
| JSZip 3.10 | Existing ZIP / Office containers; lazy worker import | MIT/GPL dual option; mature | Entry, expansion, ratio and path limits; never extract to disk automatically. |
| docx 9.9 | Existing Word text export; lazy | MIT; active | No exact layout claims. Avoid loading in shell. |
| tesseract.js 7 / tesseract.js-core 7 | Proposed local English OCR, dedicated worker and WASM | Apache-2.0; maintained upstream | Approve only same-origin worker/core/model assets, explicit OCR asset loading, page-at-a-time recognition, cancellation via termination. English model is sizeable; not loaded at startup. Accuracy depends on scan. No remote OCR. |
| @tesseract.js-data/eng | Packaged English trained data | Npm package declares MIT; upstream tessdata models are Apache-2.0 | Static model distribution instead of runtime CDN requests. Record asset sizes at build and copy locally with the upstream model license and source notice. |
| Browser Canvas / OffscreenCanvas / WebCrypto / WebAudio | Image, checksum and WAV operations | Built-in, no npm payload | Detect actual encoding support; bound dimensions and decoded samples. Processing worker can be terminated. |

No new spreadsheet, HEIC, AVIF encoder, FFmpeg, AI or metadata dependency is approved by this audit. Use existing ZIP infrastructure for bounded OOXML extraction and native JSON/CSV. Defer engines requiring additional audit and fixtures. Do not expose them as production tools.

Alternatives considered: FFmpeg WASM adds large lazy assets and licensing/codec questions; WebCodecs alone needs demux/mux infrastructure. SheetJS community package release/security distribution needs a separate decision. exifr is useful for broad EXIF reading but selective binary cleanup still needs container validation. Native bounded parsers initially cover explicitly documented fields. Canvas output is JPEG/PNG/WebP only after MIME verification.

Bundle budgets: keep heavy processors out of initial React imports; load one engine per job. Worker jobs use transferred copies, never detach workspace originals. One decoded image/page per job. CI retains npm lockfile; run npm audit and inspect reported paths before release. A clean audit does not guarantee absence of vulnerabilities.

Primary references: [Tesseract.js local installation](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md), [Tesseract.js](https://github.com/naptha/tesseract.js), [trained data source and license](https://github.com/naptha/tessdata/tree/gh-pages), [Squoosh architecture](https://github.com/GoogleChromeLabs/squoosh).
