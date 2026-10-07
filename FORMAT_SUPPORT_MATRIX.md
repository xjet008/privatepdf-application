# Format support matrix

| Format | Inspect / input | Output | Limits |
|---|---|---|---|
| PDF | PDF.js preview/text; pdf-lib page/form tools; English scan OCR | PDF, text, text-only DOCX, page-image ZIP, JSON reports | Unencrypted. OCR output is rasterized; no certified signing. |
| JPEG / PNG / WebP | Signature and documented metadata; decoded image transformations | JPEG / PNG / WebP | Encoder MIME verified. 24 MP, 16,384 px edge. Re-encoding may change profiles. JPEG transparency flattens to chosen color. |
| GIF / BMP | Browser image decoder; GIF requires first-frame consent | Still JPEG / PNG / WebP | Animation export is not supported. |
| SVG / HEIC / TIFF / AVIF | Basic signature identification where supported | No image conversion | Not exposed as conversion input; decoder/encoder audit needed. SVG is never injected or previewed as active markup. |
| DOCX / PPTX | Bounded OOXML text, properties and embedded media | TXT / JSON / extracted original assets | Structural extraction, not Office layout rendering. |
| XLSX | OOXML properties and embedded media | JSON / extracted assets | Cell editing and spreadsheet conversion planned. |
| TXT / CSV / TSV / JSON | UTF-8 text/data processing | TXT / CSV / TSV / JSON / binary Base64 output | 20 MB text input; CSV limits 100k rows, 10k columns. Formula escaping defaults on. |
| ZIP | Bounded inspect/extract; safe names | ZIP / extracted assets | No encrypted ZIP. 2,000 entries, 200 MB total, 100 MB entry, 200:1 declared ratio and actual streaming caps. |
| Browser-decodable audio | WebAudio decode; trim/gain/normalization/fades | PCM WAV | Codec support varies. Input 30 MB; duration 10 min; mono/stereo only. |
| Browser-decodable video | Local video seek/render | PNG frame | 24 MP frame cap; no video transcoding. |
| Other files | Checksums, rename, ZIP and basic signature report | Original bytes / JSON / Base64 | An extension is not proof of format; unsupported metadata is not silently reported as absent. |

Core browser worker/canvas operations require a current browser. A detected container does not imply every embedded codec can decode. Runtime errors explain unsupported decoding/encoding; no fallback quietly changes the requested output type.
