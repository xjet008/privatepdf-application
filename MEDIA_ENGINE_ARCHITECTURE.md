# Media engine architecture

Session files are Blob-backed File objects, assigned stable IDs, source and parent IDs. Opening tools does not discard them. Outputs can replace the active selection while originals remain available. Files are not persisted across reloads. Saved workflows contain operation IDs and settings only.

`lib/platform/registry.ts` provides typed production definitions and option schemas. `dispatch.ts` validates actual signatures, numeric options, formats and input budgets. `jobs.ts` starts a lazy module worker for PDF mutation, image, metadata, file and data engines. Copies are transferred to workers so workspace files remain intact. Success/error/cancellation always terminates the job worker. Native DOM, PDF rendering, media decoding and OCR use dedicated APIs; PDF.js and Tesseract have their own workers.

The image engine decodes one image, creates a bounded OffscreenCanvas, transforms and verifies the returned encoder MIME. ImageBitmaps are closed and canvas backing stores released. The metadata engine can preserve encoded pixels while rebuilding JPEG/PNG/WebP containers. It exposes supported fields rather than guessing unseen tags. Office XML is parsed as inert XML, never inserted into HTML. Archives have declared and actual expansion checks.

Batch jobs run sequentially, preserve partial success and retry failed files. Group operations (merge, ZIP, duplicates, rename) operate on a bounded group. Workflows run ordered steps in memory and stop on incompatible input or failure; the last completed result remains available. Large batches should use transformations returning fewer/lighter files. No parallel high-resolution decodes.

Audio uses browser decodeAudioData and exports mono/stereo PCM 16-bit WAV. Video supports one PNG frame from a browser-decodable local video. No FFmpeg, arbitrary transcoding or protected streaming support is claimed.

OCR uses same-origin Tesseract worker, WASM and an English LSTM model, explicitly enabled per operation. Recognition is page-at-a-time. Searchable PDF rebuilds pages as raster content with invisible standard-font text. OCR redaction burns matching word boxes into the pixels and embeds no source PDF objects or hidden text. Recognition can miss names; page review is required. Forms and annotations become visible pixels.
