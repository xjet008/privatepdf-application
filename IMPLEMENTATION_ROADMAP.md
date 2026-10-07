# Implementation roadmap

The requested 500+ catalog is an eventual platform target, not a release claim. Production navigation is generated from implemented, tested definitions. No placeholder is counted.

1. Audit and preserve all 23 PDF tools and Python regressions.
2. Establish persistent file tray, engine contract, worker manager, bounded queue, cancellation, common errors, capabilities and export naming.
3. Migrate PDF processing through dispatch without rewriting stable operations.
4. Add shared image/metadata, text/data, archive/file and Office extraction engines. Add local OCR with explicitly loaded English assets. Inspect native audio/video and export only proven formats.
5. Add editable, saved sequential workflows, partial batch success and retry, outputs reusable without re-upload, review previews and privacy controls.
6. Add opt-in offline caching and measure engine/resource limits.
7. Version 3.1: visual PDF organization, field creation, annotation overlays, crop/print layouts, structured PDF reports, consent-based raster tools, WebP page export and business/consumer workflow presets.
8. Continue capability clusters: XLSX editing, searchable multilingual OCR, scan auto-deskew, trusted signing, HEIC/TIFF, animation, media transcode, Office rendering, QR/barcodes, advanced annotations and local AI. Each requires a dependency audit, fixtures, actual browser support and privacy tests before production.

Release gates: existing regressions; representative semantic tests for every engine; browser worker, cancellation, persistence, workflow, image, mobile and accessibility checks; no file-bearing network requests; valid decoded output; honest metadata and format matrices. A planned item cannot become Production merely because a button exists.
