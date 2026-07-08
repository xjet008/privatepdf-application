# PrivatePDF

A premium, privacy-first, fully offline PDF toolkit built with Streamlit.
**100% of processing happens locally on your device. No files are ever uploaded to any server.**

## Features

### Organize
- **Merge PDFs** — Combine multiple PDFs in any order
- **Split PDF** — By page range, every N pages, or into single pages
- **Rotate / Reorder** — Rotate selected pages and reorder them with a thumbnail preview
- **Remove Pages** — Remove specific pages or ranges

### Optimize
- **Compress PDF** — Three quality presets (Low / Medium / High)
- **Advanced Compression** — Batch compression with metadata stripping and size summary

### Convert & Extract
- **Extract Text** — Pull all text from a PDF to a .txt file
- **Extract Tables** — Export tables to Excel (.xlsx) or CSV (ZIP bundle)
- **Extract Images** — Preview and download all embedded images as a ZIP
- **Compare PDFs** — Side-by-side text and metadata diff of two files

### Security & Privacy
- **Protect PDF** — Encrypt with user and owner passwords; control print/copy permissions
- **Unlock PDF** — Remove password protection (requires the password)
- **Redact Content** — Keyword-based and rectangular area redaction (permanent)
- **Sanitize PDF** — Strip metadata, JavaScript, annotations, and embedded files
- **Metadata Editor** — View, edit, or completely strip all metadata fields

### Annotate
- **Add Watermark** — Text watermark (font, size, opacity, angle) or image watermark (position, scale)
- **Page Numbers** — Configurable position, prefix/suffix, header, and footer text

### OCR & Intelligence
- **OCR PDF** — Convert scanned PDFs into searchable PDFs using PaddleOCR
  - Supports English, Urdu, Arabic, French, German, Spanish, Chinese, Japanese, Korean
  - Output as searchable PDF or plain text
- **PDF Info** — Full metadata and document properties viewer with page thumbnails

## Setup

### Prerequisites
- Python 3.10 or higher
- pip

### Quick Start

```bash
# Clone or download the project
cd privatepdf

# Create a virtual environment
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate

# Install core dependencies
pip install -r requirements.txt

# Run the app
streamlit run app.py
```

The app will open at `http://localhost:8501`.

### OCR Support (Optional)

OCR requires PaddleOCR and PaddlePaddle. These are large packages (~1 GB) and are **not** installed by default.

```bash
pip install paddlepaddle paddleocr
```

OCR models are downloaded automatically on first use (~200 MB, stored in `~/.paddleocr/`).

## Project Structure

```
privatepdf/
├── app.py              # Main Streamlit application
├── requirements.txt    # Core Python dependencies
├── pyproject.toml      # Project metadata
├── README.md
└── utils/
    ├── __init__.py
    └── pdf_utils.py    # All PDF processing logic (modular, well-commented)
```

## Privacy

- All PDF processing is done in-process using PyMuPDF (fitz), pypdf, and pdfplumber.
- No network requests are made during document processing.
- Temporary files (if any) are cleaned up immediately after use.
- The only network activity is the one-time download of PaddleOCR models if OCR is used.

## Dependencies

| Package      | Purpose                                    |
|--------------|--------------------------------------------|
| streamlit    | Web UI framework                           |
| pymupdf      | Core PDF engine (merge, split, render, OCR overlay, redact, watermark) |
| pypdf        | Password protection / encryption           |
| pdfplumber   | Table extraction                           |
| Pillow       | Image processing for compression/watermark |
| openpyxl     | Excel export for table extraction          |
| paddleocr*   | High-accuracy OCR engine (optional)        |
| paddlepaddle*| Deep learning framework for PaddleOCR (optional) |

## Packaging as a Desktop App (optional)

```bash
pip install pyinstaller
pyinstaller --onefile --name PrivatePDF app.py
```

The resulting binary in `dist/` can be run without Python installed.
