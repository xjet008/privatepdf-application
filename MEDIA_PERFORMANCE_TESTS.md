# Media performance and verification

Test host: Windows, installed headless Edge, Node 24, production Next build. Browser tests use one worker. Recorded wall times include navigation, fixtures, downloads and assertions; they are **not** standalone codec benchmarks or universal device performance claims.

Final local validation: production build successful; 48 TypeScript engine tests, 13 Python tests and all 27 browser tests passed. The complete browser run took 4.1 minutes. This includes the regression for duplicate filenames maintaining independent queue status and retrying only failed inputs.

Measured final initial shell: eight HTML-referenced script requests, 662,395 bytes raw; 204,158 bytes estimated with gzip. This excludes CSS and lazy engine/model assets. The initial JavaScript target is 250 KB compressed; subsequent engine downloads are explicit/lazy. English OCR selected core/model loads about 7 MB, outside the shell budget.

Final verification also covers clipboard input, complete batch ZIP export, actual PCM WAV trim/gain, opt-in offline shell/visited-tool reuse without caching user files, and public import HEAD-before-GET. Mobile/workflow/privacy and light/dark/home/invoice/help accessibility scans pass. Native video uses a licensed local WPT fixture, with output dimensions and decoded pixels checked.

Representative final browser cases: file reuse 7.5 s; saved three-step workflow 8.9 s; nine image operations with decode/pixel checks 15.1 s; partial failure/cancel 4.1 s; three Office extraction operations 7.5 s; English OCR plus searchable output and PDF text extraction 10.1 s; raster OCR redaction 16.6 s; JPEG XMP edit and lossless cleanup 6.1 s. All passed. Accessibility scans have a 120 s harness ceiling without weakening their assertions.

Enforced budgets: one decoded image at a time; 24 megapixels / 16,384 px edges; 100 MB per source/PDF job; 200 MB group utilities/workflow input; 20 MB text; 100k CSV rows / 10k columns; one million transpose cells; 2k ZIP entries with declared/actual expansion caps; 30 MB audio input, ten-minute mono/stereo decode; five-minute generic worker timeout; 256 MB result-to-tray promotion. These are upper safety ceilings, not promises that all mobile devices can handle them.

Heavy engines are dynamic imports. Offscreen image workers terminate per job and close ImageBitmaps. Native media cleanup releases object URLs, canvas storage and AudioContexts. Tesseract reuses one worker within a job and terminates after completion/cancellation; its English model loads only after explicit enablement. Page-at-a-time OCR avoids decoding an entire scan simultaneously, but rebuilt PDF output still accumulates in memory.

Fixtures/checks cover PDF rotation/forms/page order, quoted multiline CSV and hostile headers, corrupted JSON, ZIP traversal/expansion, misleading image extensions, decoded redaction pixels, JPEG cleanup preserving original encoded image bytes, local OCR/searchable layers, literal OCR redaction and actual audio/video exports. Request instrumentation asserts no uploads or external processing for PDF/image/OCR. Public URL tests assert HEAD analysis precedes a user-triggered GET.

Not yet measured: 400-image photographer jobs, 1,000 media transformations, 70-page scanned contract OCR/redaction end-to-end, 4K long video transcode, every mobile browser, peak resident memory and broad multilingual/HEIC/TIFF corpora. These remain release work for the advanced planned engines. Current limits and the roadmap are visible rather than replaced by unverified speed claims.
