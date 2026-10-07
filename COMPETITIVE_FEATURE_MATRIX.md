# Competitive capability research

Research date: 7 October 2026. Primary product/project documentation, used to identify jobs rather than copy branding.

| Capability cluster | Reference | Workspace position / gap |
|---|---|---|
| PDF page organization, forms, signatures, OCR and redaction | [Adobe Acrobat tools](https://www.adobe.com/acrobat/online/pdf-editor.html), [redaction learning guide](https://experienceleague.adobe.com/en/docs/document-cloud-learn/acrobat-learning/advanced-tasks/protect/redact) | Preserve existing tools; local OCR/raster redaction. Trusted digital signing and advanced editing planned. |
| Image codecs / quality / previews | [GoogleChromeLabs Squoosh](https://github.com/GoogleChromeLabs/squoosh) | Bounded native image transforms and metadata cleanup. AVIF/HEIC and advanced codec comparisons planned. |
| Local OCR worker infrastructure | [Tesseract.js](https://github.com/naptha/tesseract.js) | Same-origin English model, explicit load, page-at-a-time operation. Multilingual profiles and correction UI planned. |
| Office document structures | [ECMA-376 Office Open XML](https://ecma-international.org/publications-and-standards/standards/ecma-376/) | Bounded text/properties/media extraction. Pixel-accurate Microsoft layout and spreadsheet editing not claimed. |
| Batch and multi-step processing | Shared user jobs across these categories | Persistent tray, partial batch success and editable saved workflows. Large-file disk staging and advanced business profiles planned. |

The differentiating job is completing several operations on the same local files without repeatedly exporting and re-uploading intermediates. Breadth follows tested reusable engines, not separate pages for every format pair.
