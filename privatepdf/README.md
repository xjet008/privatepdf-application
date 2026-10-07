# PrivatePDF local Python toolkit

Run this toolkit on localhost for specialist document operations. Processing happens in the Python process. A remotely hosted Streamlit installation receives uploads on its server.

## Setup

Python 3.12 is recommended. From the repository root:

```sh
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r privatepdf/requirements.txt
streamlit run privatepdf/app.py --server.address 127.0.0.1
```

Core installation includes Streamlit, PyMuPDF, pypdf with AES support, Pillow, pdfplumber, openpyxl, python-docx, and python-pptx. The default UI uses the same classic green and paper palette as the browser workspace, with system fonts.

## Specialist tools

- AES-256 password protection with print/copy permission flags; unlocking requires the password. Reader permission flags are advisory and depend on the PDF viewer.
- Permanent keyword or rectangular-area redaction. Check both visual output and extracted text before sharing a sensitive document.
- Sanitization removes scripts, attachments, hidden text, metadata, links, and annotations. This is not a formal compliance certification or a substitute for reviewing sensitive files.
- Image compression replaces complete image objects, preserves transparent images, and processes shared images once.
- Table extraction to Excel or zipped CSV, embedded-image extraction, and selectable-text extraction.
- Merge, split, rotate, reorder, remove, text/image watermarks, numbering, metadata, page rendering, and text comparison.
- DOCX/PPTX conversion uses LibreOffice when installed. Without LibreOffice, only extracted Latin text is converted; images, tables, layouts, and unsupported scripts may be lost. Long fallback text now paginates rather than failing or being truncated.
- PDF to DOCX is a text export, not a layout-preserving conversion. PDF comparison detects text/metadata changes and added/removed pages, not image changes.

## Optional OCR

The current adapter uses the PaddleOCR 2.x API and one language model per job:

```sh
pip install -r privatepdf/requirements-ocr.txt
```

PaddlePaddle availability depends on the Python version, OS, and architecture. Use a supported Python 3.10–3.12 environment if its wheels are unavailable. Models can download on first use; provision and test them before working offline. OCR was not exercised in the core regression suite. Searchable overlays need review, especially for scripts not supported by the overlay font.

## Tests

```sh
pip install pytest
python -m pytest tests/test_pdf_utils.py -q
```

Tests cover page selection, AES permissions and wrong passwords, image decoding after compression, diagonal watermarking, opacity, script/attachment/hidden-text removal, comparison of added/removed pages, and long DOCX fallback pagination. The modern browser workspace and deployment instructions are in the repository's main README.
