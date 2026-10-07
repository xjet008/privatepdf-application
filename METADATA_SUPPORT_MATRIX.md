# Metadata support matrix

| Container | Inspect | Modify / cleanup | Preservation |
|---|---|---|---|
| JPEG | Dimensions; selected EXIF camera, orientation, GPS, copyright/software; raw XMP; ICC and APP11 provenance indicators | Set XMP copyright/author; remove APP1–APP15 and comments, optionally preserve ICC | Encoded scan bytes unchanged. Minimal orientation retained when needed. Content-credential blocks can be removed by broad cleanup; signatures are not verified or fabricated. |
| PNG | Dimensions, animation marker, optional text/EXIF/ICC/time chunk inventory | Strip tEXt/iTXt/zTXt/eXIf/tIME; optional ICC removal | Core chunks, compressed pixels and animation chunks retained. Binary/compressed tag values are not fully decoded. |
| WebP | Extended dimensions, animation flag, EXIF/XMP/ICC | Remove EXIF/XMP; optional ICC removal; rebuild RIFF size and VP8X flags | Image/animation bitstream retained. |
| PDF | Existing document report and Info/XMP editor | Clear Info/XMP or update standard fields | This alone does not remove document content/attachments. OCR raster redaction creates a new PDF without source objects. |
| OOXML | Core/app properties as inert XML | Read only | No macro execution or modification. |
| TIFF / HEIF / AVIF / audio / video | Signature identification only in universal inspector | No metadata cleanup | Detailed tag editing is planned, not counted as available. |

Selective GPS-only, camera-only, copyright-preserving sanitization and custom tag editing are planned. Broad image cleanup currently removes optional groups together. No claim of comprehensive provenance verification or AI-origin detection. Metadata removal does not prove that a file was or was not AI-generated.
