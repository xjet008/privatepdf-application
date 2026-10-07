# Architecture audit — 7 October 2026

Baseline: branch `codex/classic-privatepdf-v2`, 23 working browser tools and an independent local Python toolkit. Existing unit, browser and Python regressions are retained.

Next 16 / React 19 supplies a client workspace with lazy PDF.js rendering. pdf-lib handles PDF mutation; docx handles text-only Word export; JSZip handles downloads. All browser processing is local. There is no document upload endpoint. PDF.js assets are served from the application origin.

The classic paper/forest palette, accessible labels, dark theme, invoice arithmetic, rotation fixes and Python tools are sound foundations. The main component mixes navigation, configuration and session state; switching tools discards selected files. There is no common file abstraction, cancellable worker manager, pipeline, queue, format registry or media processing platform. The 100 MB / 30 file PDF batch guard bounds memory but is not a universal file policy.

Upgrade: preserve the PDF implementation and controls; move shared types/options out of the PDF library import; introduce typed tool definitions, Blob-backed session files, lazy engine dispatch, transferable worker jobs, progress/cancellation, reusable export and sequential workflows. Split new tray, schema editor, job panel, workflow editor and preview into independent components. Keep file content in RAM by default; store only explicitly saved workflow settings. No broad dependency collection or backend converters.

Risks: PDF object rewriting cannot guarantee removal of sensitive page content; real redaction must rebuild visible pages. Browser image encoding does not preserve every ICC profile or animation. Office extraction is structural, not exact Microsoft Office rendering. Browser media decoding and public URL retrieval depend on codecs and CORS. These limits must appear beside the relevant actions.
