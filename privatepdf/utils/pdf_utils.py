"""
PrivatePDF — PDF processing utilities
Operations run in the Python process. Run the toolkit locally to keep files on your device.
"""

from __future__ import annotations

import io
import os
import re
import secrets
import struct
import tempfile
import zipfile
from pathlib import Path
from typing import Any

import fitz  # PyMuPDF
import pdfplumber
from PIL import Image
from pypdf import PdfReader, PdfWriter


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _bytes_to_pdf(data: bytes) -> fitz.Document:
    """Open PDF from raw bytes."""
    return fitz.open(stream=data, filetype="pdf")


def _doc_to_bytes(doc: fitz.Document) -> bytes:
    """Serialise a fitz document to bytes and close it."""
    try:
        return doc.tobytes(garbage=4, deflate=True)
    finally:
        doc.close()


def _open_tmp(data: bytes, suffix: str = ".pdf") -> str:
    """Write bytes to a temp file and return its path."""
    fd, path = tempfile.mkstemp(suffix=suffix)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    return path


# ---------------------------------------------------------------------------
# 1. Merge PDFs
# ---------------------------------------------------------------------------

def merge_pdfs(pdf_bytes_list: list[bytes]) -> bytes:
    """Merge multiple PDFs into one."""
    writer = PdfWriter()
    for data in pdf_bytes_list:
        reader = PdfReader(io.BytesIO(data))
        for page in reader.pages:
            writer.add_page(page)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# 2. Split PDF
# ---------------------------------------------------------------------------

def split_pdf_by_range(pdf_bytes: bytes, ranges: list[tuple[int, int]]) -> list[bytes]:
    """
    Extract page ranges from a PDF.
    ranges: list of (start, end) 1-indexed inclusive tuples.
    """
    reader = PdfReader(io.BytesIO(pdf_bytes))
    if not ranges or any(start < 1 or end < start or end > len(reader.pages) for start, end in ranges):
        raise ValueError(f"Page ranges must be between 1 and {len(reader.pages)}.")
    results: list[bytes] = []
    for start, end in ranges:
        writer = PdfWriter()
        for i in range(start - 1, end):
            writer.add_page(reader.pages[i])
        buf = io.BytesIO()
        writer.write(buf)
        results.append(buf.getvalue())
    return results


def split_pdf_every_n(pdf_bytes: bytes, n: int) -> list[bytes]:
    """Split PDF into chunks of n pages."""
    if not isinstance(n, int) or n < 1:
        raise ValueError("Pages per part must be a positive integer.")
    reader = PdfReader(io.BytesIO(pdf_bytes))
    total = len(reader.pages)
    ranges = [(i + 1, min(i + n, total)) for i in range(0, total, n)]
    return split_pdf_by_range(pdf_bytes, ranges)


def split_pdf_single_pages(pdf_bytes: bytes) -> list[bytes]:
    """Extract every page as its own PDF."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    return split_pdf_by_range(pdf_bytes, [(i + 1, i + 1) for i in range(len(reader.pages))])


# ---------------------------------------------------------------------------
# 3. Compress PDF
# ---------------------------------------------------------------------------

def compress_pdf(pdf_bytes: bytes, quality: str = "medium") -> bytes:
    """
    Compress PDF by re-encoding images.
    quality: 'low' (aggressive), 'medium' (balanced), 'high' (minimal loss)
    """
    dpi_map = {"low": 72, "medium": 120, "high": 150}
    jpg_map = {"low": 40, "medium": 65, "high": 85}
    dpi = dpi_map.get(quality, 120)
    jpg_quality = jpg_map.get(quality, 65)

    doc = _bytes_to_pdf(pdf_bytes)
    processed = set()
    for page in doc:
        img_list = page.get_images(full=True)
        for img_info in img_list:
            xref = img_info[0]
            # Shared images need one replacement; preserve transparent images.
            if xref in processed or img_info[1]:
                continue
            processed.add(xref)
            try:
                base_image = doc.extract_image(xref)
                img_data = base_image["image"]
                img = Image.open(io.BytesIO(img_data)).convert("RGB")
                # Downsample
                max_size = (max(1, int(img.width * dpi / 150)), max(1, int(img.height * dpi / 150)))
                if max_size[0] < img.width:
                    img = img.resize(max_size, Image.LANCZOS)
                out = io.BytesIO()
                img.save(out, format="JPEG", quality=jpg_quality, optimize=True)
                # Updating only the stream leaves /Filter, dimensions, and color
                # space inconsistent. replace_image updates the image dictionary.
                if len(out.getvalue()) < len(img_data):
                    page.replace_image(xref, stream=out.getvalue())
            except Exception:
                pass  # Skip images that can't be processed

    buf = doc.tobytes(garbage=4, deflate=True, clean=True)
    doc.close()
    return buf if len(buf) < len(pdf_bytes) else pdf_bytes


# ---------------------------------------------------------------------------
# 4. Rotate Pages
# ---------------------------------------------------------------------------

def rotate_pages(pdf_bytes: bytes, page_indices: list[int], angle: int) -> bytes:
    """
    Rotate specific pages by angle degrees (90, 180, 270).
    page_indices: 0-indexed list of pages to rotate.
    """
    doc = _bytes_to_pdf(pdf_bytes)
    for i in page_indices:
        if 0 <= i < doc.page_count:
            page = doc[i]
            page.set_rotation((page.rotation + angle) % 360)
    return _doc_to_bytes(doc)


# ---------------------------------------------------------------------------
# 5. Remove Pages
# ---------------------------------------------------------------------------

def remove_pages(pdf_bytes: bytes, page_indices: list[int]) -> bytes:
    """Remove pages at given 0-indexed positions."""
    doc = _bytes_to_pdf(pdf_bytes)
    if any(i < 0 or i >= doc.page_count for i in page_indices) or len(set(page_indices)) >= doc.page_count:
        doc.close()
        raise ValueError("Select valid pages and keep at least one page.")
    # Delete in reverse order to preserve indices
    for i in sorted(set(page_indices), reverse=True):
        if 0 <= i < doc.page_count:
            doc.delete_page(i)
    return _doc_to_bytes(doc)


# ---------------------------------------------------------------------------
# 6. Reorder Pages
# ---------------------------------------------------------------------------

def reorder_pages(pdf_bytes: bytes, new_order: list[int]) -> bytes:
    """
    Reorder PDF pages.
    new_order: list of 0-indexed page numbers in desired output order.
    """
    doc = _bytes_to_pdf(pdf_bytes)
    if not new_order or any(i < 0 or i >= doc.page_count for i in new_order):
        doc.close()
        raise ValueError("Select a nonempty sequence of valid page numbers.")
    doc.select(new_order)
    return _doc_to_bytes(doc)


# ---------------------------------------------------------------------------
# 7. Text Watermark
# ---------------------------------------------------------------------------

def add_text_watermark(
    pdf_bytes: bytes,
    text: str,
    opacity: float = 0.25,
    angle: int = 45,
    font_size: int = 60,
    color: tuple[float, float, float] = (0.08, 0.72, 0.65),
) -> bytes:
    """Overlay a diagonal text watermark on every page."""
    doc = _bytes_to_pdf(pdf_bytes)
    for page in doc:
        rect = page.rect
        center = fitz.Point(rect.width / 2, rect.height / 2)

        # Build a temporary overlay page for the watermark
        shape = page.new_shape()
        shape.insert_text(
            center,
            text,
            fontname="helv",
            fontsize=font_size,
            color=color,
            # insert_text rotate only accepts quarter turns. Morph supports the
            # arbitrary diagonal angle selected in the UI.
            rotate=0,
            morph=(center, fitz.Matrix(angle)),
            render_mode=0,
            fill_opacity=opacity,
            stroke_opacity=opacity,
        )
        shape.finish()
        shape.commit()
    return _doc_to_bytes(doc)


# ---------------------------------------------------------------------------
# 8. Image Watermark
# ---------------------------------------------------------------------------

def add_image_watermark(
    pdf_bytes: bytes,
    image_bytes: bytes,
    position: str = "center",
    opacity: float = 0.3,
    scale: float = 0.3,
) -> bytes:
    """Overlay an image watermark on every page."""
    doc = _bytes_to_pdf(pdf_bytes)
    # Apply opacity to image alpha in memory; the old code ignored this option.
    if not 0 <= opacity <= 1 or not 0 < scale <= 1:
        doc.close()
        raise ValueError("Use opacity between 0 and 1 and scale greater than 0 up to 1.")
    image = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
    image.putalpha(image.getchannel("A").point(lambda value: round(value * opacity)))
    image_buf = io.BytesIO()
    image.save(image_buf, format="PNG")

    for page in doc:
        rect = page.rect
        iw = rect.width * scale
        ih = rect.height * scale

        pos_map = {
            "center": fitz.Rect(
                (rect.width - iw) / 2,
                (rect.height - ih) / 2,
                (rect.width + iw) / 2,
                (rect.height + ih) / 2,
            ),
            "top-left": fitz.Rect(20, 20, 20 + iw, 20 + ih),
            "top-right": fitz.Rect(rect.width - iw - 20, 20, rect.width - 20, 20 + ih),
            "bottom-left": fitz.Rect(20, rect.height - ih - 20, 20 + iw, rect.height - 20),
            "bottom-right": fitz.Rect(
                rect.width - iw - 20, rect.height - ih - 20, rect.width - 20, rect.height - 20
            ),
        }
        target = pos_map.get(position, pos_map["center"])
        page.insert_image(target, stream=image_buf.getvalue(), overlay=True, keep_proportion=True)

    return _doc_to_bytes(doc)


# ---------------------------------------------------------------------------
# 9. Page Numbers & Header/Footer
# ---------------------------------------------------------------------------

def add_page_numbers(
    pdf_bytes: bytes,
    position: str = "bottom-center",
    font_size: int = 10,
    start_number: int = 1,
    prefix: str = "",
    suffix: str = "",
    header_text: str = "",
    footer_text: str = "",
) -> bytes:
    """Add page numbers and optional header/footer to every page."""
    doc = _bytes_to_pdf(pdf_bytes)
    for idx, page in enumerate(doc):
        rect = page.rect
        num_label = f"{prefix}{idx + start_number}{suffix}"
        margin = 20

        # Page number placement
        pos_map = {
            "bottom-center": fitz.Point(rect.width / 2, rect.height - margin),
            "bottom-left": fitz.Point(margin + 20, rect.height - margin),
            "bottom-right": fitz.Point(rect.width - margin - 40, rect.height - margin),
            "top-center": fitz.Point(rect.width / 2, margin + font_size),
            "top-left": fitz.Point(margin + 20, margin + font_size),
            "top-right": fitz.Point(rect.width - margin - 40, margin + font_size),
        }
        pt = pos_map.get(position, pos_map["bottom-center"])

        shape = page.new_shape()
        shape.insert_text(pt, num_label, fontsize=font_size, color=(0.3, 0.3, 0.3))
        if header_text:
            shape.insert_text(
                fitz.Point(rect.width / 2, margin + font_size),
                header_text,
                fontsize=font_size,
                color=(0.3, 0.3, 0.3),
            )
        if footer_text:
            shape.insert_text(
                fitz.Point(rect.width / 2, rect.height - margin),
                footer_text,
                fontsize=font_size,
                color=(0.3, 0.3, 0.3),
            )
        shape.finish()
        shape.commit()
    return _doc_to_bytes(doc)


# ---------------------------------------------------------------------------
# 10. Protect & Unlock PDF
# ---------------------------------------------------------------------------

def protect_pdf(
    pdf_bytes: bytes,
    user_password: str,
    owner_password: str = "",
    allow_printing: bool = True,
    allow_copy: bool = False,
) -> bytes:
    """Encrypt a PDF with a password."""
    if not user_password:
        raise ValueError("Enter a nonempty password.")
    owner_pwd = owner_password or secrets.token_urlsafe(32)
    writer = PdfWriter(clone_from=io.BytesIO(pdf_bytes))

    permissions = 0
    if allow_printing:
        permissions |= 4 | 2048  # print, including high quality
    if allow_copy:
        permissions |= 16  # copy

    writer.encrypt(
        user_password=user_password,
        owner_password=owner_pwd,
        algorithm="AES-256",
        permissions_flag=permissions,
    )
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def unlock_pdf(pdf_bytes: bytes, password: str) -> bytes | None:
    """Remove PDF password protection. Returns None if password is wrong."""
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            if not reader.decrypt(password):
                return None
        writer = PdfWriter()
        for page in reader.pages:
            writer.add_page(page)
        buf = io.BytesIO()
        writer.write(buf)
        return buf.getvalue()
    except Exception:
        return None


# ---------------------------------------------------------------------------
# 11. PDF Metadata
# ---------------------------------------------------------------------------

def get_pdf_info(pdf_bytes: bytes) -> dict[str, Any]:
    """Return PDF metadata and basic document info."""
    doc = _bytes_to_pdf(pdf_bytes)
    meta = doc.metadata or {}
    info = {
        "page_count": doc.page_count,
        "title": meta.get("title", ""),
        "author": meta.get("author", ""),
        "subject": meta.get("subject", ""),
        "creator": meta.get("creator", ""),
        "producer": meta.get("producer", ""),
        "creation_date": meta.get("creationDate", ""),
        "mod_date": meta.get("modDate", ""),
        "keywords": meta.get("keywords", ""),
        "format": doc.name,
        "encrypted": doc.is_encrypted,
        "page_size": None,
    }
    if doc.page_count > 0:
        p = doc[0]
        info["page_size"] = f"{p.rect.width:.1f} x {p.rect.height:.1f} pt"
    doc.close()
    return info


def edit_metadata(pdf_bytes: bytes, new_meta: dict[str, str]) -> bytes:
    """Update PDF metadata fields."""
    doc = _bytes_to_pdf(pdf_bytes)
    doc.set_metadata(new_meta)
    return _doc_to_bytes(doc)


def strip_metadata(pdf_bytes: bytes) -> bytes:
    """Remove all metadata from PDF."""
    doc = _bytes_to_pdf(pdf_bytes)
    doc.set_metadata({})
    doc.del_xml_metadata()
    return _doc_to_bytes(doc)


# ---------------------------------------------------------------------------
# 12. Page Thumbnails
# ---------------------------------------------------------------------------

def get_page_thumbnails(pdf_bytes: bytes, dpi: int = 72) -> list[bytes]:
    """Render each page as a PNG thumbnail (bytes)."""
    doc = _bytes_to_pdf(pdf_bytes)
    mat = fitz.Matrix(dpi / 72, dpi / 72)
    thumbs: list[bytes] = []
    for page in doc:
        pix = page.get_pixmap(matrix=mat, alpha=False)
        thumbs.append(pix.tobytes("png"))
    doc.close()
    return thumbs


# ---------------------------------------------------------------------------
# 13. Redact Sensitive Content
# ---------------------------------------------------------------------------

def redact_by_text(pdf_bytes: bytes, keywords: list[str]) -> bytes:
    """Permanently redact all occurrences of keywords (case-insensitive)."""
    doc = _bytes_to_pdf(pdf_bytes)
    for page in doc:
        for kw in keywords:
            rects = page.search_for(kw, quads=False)
            for rect in rects:
                annot = page.add_redact_annot(rect, fill=(0, 0, 0))
                annot.set_colors(stroke=(0, 0, 0), fill=(0, 0, 0))
                annot.update()
        page.apply_redactions()
    return _doc_to_bytes(doc)


def redact_by_rects(pdf_bytes: bytes, redact_specs: list[dict]) -> bytes:
    """
    Permanently redact rectangular areas.
    redact_specs: list of {"page": int (0-indexed), "x0": float, "y0": float, "x1": float, "y1": float}
    """
    doc = _bytes_to_pdf(pdf_bytes)
    for spec in redact_specs:
        page_num = spec.get("page", 0)
        if 0 <= page_num < doc.page_count:
            page = doc[page_num]
            rect = fitz.Rect(spec["x0"], spec["y0"], spec["x1"], spec["y1"])
            annot = page.add_redact_annot(rect, fill=(0, 0, 0))
            annot.update()
            page.apply_redactions()
    return _doc_to_bytes(doc)


# ---------------------------------------------------------------------------
# 14. Sanitize PDF
# ---------------------------------------------------------------------------

def sanitize_pdf(pdf_bytes: bytes) -> bytes:
    """
    Remove hidden data: metadata, JavaScript, embedded files,
    annotations, and other non-visible content.
    """
    doc = _bytes_to_pdf(pdf_bytes)

    # del_xml_metadata alone does not remove JavaScript. Use the PDF scrubber
    # to remove scripts, attachments, hidden text, links, and metadata together.
    doc.xref_set_key(doc.pdf_catalog(), "OpenAction", "null")
    names_kind, names_value = doc.xref_get_key(doc.pdf_catalog(), "Names")
    if names_kind == "xref":
        doc.xref_set_key(int(names_value.split()[0]), "JavaScript", "null")
    elif names_kind == "dict":
        doc.xref_set_key(doc.pdf_catalog(), "Names/JavaScript", "null")
    for xref in range(1, doc.xref_length()):
        # scrub blanks script bodies but can retain the document JavaScript
        # name tree. Remove action entries and name-tree references as well.
        try:
            keys = doc.xref_get_keys(xref)
        except (RuntimeError, ValueError):
            continue
        for key in ("JavaScript", "AA"):
            if key in keys:
                doc.xref_set_key(xref, key, "null")
        if "S" in keys and doc.xref_get_key(xref, "S")[1] == "/JavaScript":
            doc.xref_set_key(xref, "JS", "null")
            doc.xref_set_key(xref, "S", "null")
    doc.scrub(attached_files=True, embedded_files=True, javascript=True,
              metadata=True, xml_metadata=True, hidden_text=True,
              remove_links=True, reset_fields=False, reset_responses=True)

    # Remove all annotations
    for page in doc:
        annots = list(page.annots())
        for annot in annots:
            try:
                page.delete_annot(annot)
            except Exception:
                pass

    # Remove embedded files
    try:
        for ef_name in doc.embfile_names():
            doc.embfile_del(ef_name)
    except Exception:
        pass

    # Linearized output is unsupported in recent MuPDF versions.
    buf = doc.tobytes(garbage=4, deflate=True, clean=True)
    doc.close()
    return buf


# ---------------------------------------------------------------------------
# 15. Extract Tables → Excel / CSV
# ---------------------------------------------------------------------------

def extract_tables_to_excel(pdf_bytes: bytes) -> bytes:
    """Extract all tables from PDF and write to .xlsx (returned as bytes)."""
    import openpyxl

    wb = openpyxl.Workbook()
    wb.remove(wb.active)  # remove default sheet

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        table_count = 0
        for page_num, page in enumerate(pdf.pages, start=1):
            tables = page.extract_tables()
            for t_idx, table in enumerate(tables):
                table_count += 1
                ws = wb.create_sheet(title=f"Page{page_num}_T{t_idx + 1}"[:31])
                for row in table:
                    ws.append([cell or "" for cell in row])

    if table_count == 0:
        ws = wb.create_sheet("No Tables Found")
        ws.append(["No tables were detected in this PDF."])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def extract_tables_to_csv(pdf_bytes: bytes) -> bytes:
    """Extract all tables from PDF and write to a zipped CSV bundle (bytes)."""
    import csv

    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
            table_count = 0
            for page_num, page in enumerate(pdf.pages, start=1):
                for t_idx, table in enumerate(page.extract_tables()):
                    table_count += 1
                    csv_buf = io.StringIO()
                    writer = csv.writer(csv_buf)
                    for row in table:
                        writer.writerow([cell or "" for cell in row])
                    zf.writestr(f"page{page_num}_table{t_idx + 1}.csv", csv_buf.getvalue())
            if table_count == 0:
                zf.writestr("no_tables.txt", "No tables were detected in this PDF.")
    return zip_buf.getvalue()


# ---------------------------------------------------------------------------
# 16. Extract Images
# ---------------------------------------------------------------------------

def extract_images(pdf_bytes: bytes) -> list[dict]:
    """
    Extract all images from PDF.
    Returns list of {"page": int, "index": int, "ext": str, "data": bytes}
    """
    doc = _bytes_to_pdf(pdf_bytes)
    images: list[dict] = []
    for page_num, page in enumerate(doc):
        for img_idx, img_info in enumerate(page.get_images(full=True)):
            xref = img_info[0]
            try:
                base = doc.extract_image(xref)
                images.append(
                    {
                        "page": page_num + 1,
                        "index": img_idx + 1,
                        "ext": base.get("ext", "png"),
                        "data": base["image"],
                        "width": base.get("width", 0),
                        "height": base.get("height", 0),
                    }
                )
            except Exception:
                pass
    doc.close()
    return images


def extract_images_to_zip(pdf_bytes: bytes) -> bytes:
    """Package all extracted images into a ZIP archive."""
    images = extract_images(pdf_bytes)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for img in images:
            fname = f"page{img['page']}_img{img['index']}.{img['ext']}"
            zf.writestr(fname, img["data"])
    return buf.getvalue()


# ---------------------------------------------------------------------------
# 17. OCR PDF → Searchable PDF
# ---------------------------------------------------------------------------

def ocr_pdf(pdf_bytes: bytes, languages: list[str] | None = None, output_text: bool = False):
    """
    Run OCR on a scanned PDF to create a searchable PDF (or plain text).

    This function lazily imports PaddleOCR so the rest of the app works
    even if PaddlePaddle is not installed.

    Returns:
        bytes (searchable PDF) if output_text is False
        str (plain text) if output_text is True
    """
    try:
        from paddleocr import PaddleOCR
    except ImportError:
        raise ImportError(
            "PaddleOCR is not installed. Run: pip install paddlepaddle paddleocr"
        )

    if languages and len(languages) > 1:
        raise ValueError("Choose one PaddleOCR language model at a time.")
    lang_str = languages[0] if languages else "en"
    ocr_engine = PaddleOCR(use_angle_cls=True, lang=lang_str, show_log=False)

    doc = _bytes_to_pdf(pdf_bytes)
    all_text: list[str] = []

    for page_num, page in enumerate(doc):
        # Render page to image
        mat = fitz.Matrix(2, 2)  # 2× for better OCR accuracy
        pix = page.get_pixmap(matrix=mat, alpha=False)
        img_bytes = pix.tobytes("png")

        # OCR the image
        result = ocr_engine.ocr(img_bytes, cls=True)

        if output_text:
            if result and result[0]:
                for line in result[0]:
                    if line and len(line) > 1:
                        all_text.append(line[1][0])
        else:
            # Add invisible text overlay at detected positions
            page_scale_x = page.rect.width / pix.width
            page_scale_y = page.rect.height / pix.height

            if result and result[0]:
                for line in result[0]:
                    if not line or len(line) < 2:
                        continue
                    bbox = line[0]
                    text = line[1][0]
                    x0 = min(p[0] for p in bbox) * page_scale_x
                    y0 = min(p[1] for p in bbox) * page_scale_y
                    x1 = max(p[0] for p in bbox) * page_scale_x
                    y1 = max(p[1] for p in bbox) * page_scale_y
                    font_size = max(6, int((y1 - y0) * 0.85))
                    page.insert_text(
                        fitz.Point(x0, y1),
                        text,
                        fontsize=font_size,
                        render_mode=3,  # invisible (3 = clip, not rendered)
                        color=(0, 0, 0),
                    )

    if output_text:
        doc.close()
        return "\n".join(all_text)

    return _doc_to_bytes(doc)


# ---------------------------------------------------------------------------
# 18. PDF Comparison
# ---------------------------------------------------------------------------

def compare_pdfs(pdf_bytes_a: bytes, pdf_bytes_b: bytes) -> dict[str, Any]:
    """
    Basic comparison between two PDFs.
    Returns a summary dict with page counts, metadata diffs, and text diffs per page.
    """
    doc_a = _bytes_to_pdf(pdf_bytes_a)
    doc_b = _bytes_to_pdf(pdf_bytes_b)

    meta_a = doc_a.metadata or {}
    meta_b = doc_b.metadata or {}

    result: dict[str, Any] = {
        "pages_a": doc_a.page_count,
        "pages_b": doc_b.page_count,
        "metadata_diff": {},
        "page_diffs": [],
    }

    # Metadata diff
    all_keys = set(meta_a) | set(meta_b)
    for k in all_keys:
        va, vb = meta_a.get(k, ""), meta_b.get(k, "")
        if va != vb:
            result["metadata_diff"][k] = {"a": va, "b": vb}

    # Per-page text comparison
    for i in range(max(doc_a.page_count, doc_b.page_count)):
        if i >= doc_a.page_count or i >= doc_b.page_count:
            result["page_diffs"].append({"page": i + 1, "changed": True,
                                         "status": "added" if i >= doc_a.page_count else "removed",
                                         "chars_a": 0 if i >= doc_a.page_count else len(doc_a[i].get_text()),
                                         "chars_b": 0 if i >= doc_b.page_count else len(doc_b[i].get_text()),
                                         "snippet_a": "" if i >= doc_a.page_count else doc_a[i].get_text()[:300],
                                         "snippet_b": "" if i >= doc_b.page_count else doc_b[i].get_text()[:300]})
            continue
        text_a = doc_a[i].get_text("text").strip()
        text_b = doc_b[i].get_text("text").strip()
        if text_a != text_b:
            result["page_diffs"].append(
                {
                    "page": i + 1,
                    "chars_a": len(text_a),
                    "chars_b": len(text_b),
                    "changed": True,
                    "snippet_a": text_a[:300],
                    "snippet_b": text_b[:300],
                }
            )
        else:
            result["page_diffs"].append({"page": i + 1, "changed": False})

    doc_a.close()
    doc_b.close()
    return result


# ---------------------------------------------------------------------------
# 19. Extract full text
# ---------------------------------------------------------------------------

def extract_text(pdf_bytes: bytes) -> str:
    """Extract all text from PDF."""
    doc = _bytes_to_pdf(pdf_bytes)
    pages_text = []
    for i, page in enumerate(doc):
        t = page.get_text("text")
        if t.strip():
            pages_text.append(f"--- Page {i + 1} ---\n{t.strip()}")
    doc.close()
    return "\n\n".join(pages_text)


# ---------------------------------------------------------------------------
# 20. Images → PDF
# ---------------------------------------------------------------------------

def images_to_pdf(image_bytes_list: list[bytes], page_size: str = "Fit to image") -> bytes:
    """
    Convert a list of image byte-strings (JPEG, PNG, WEBP, BMP, TIFF) into a
    single PDF.  Each image becomes one page.

    page_size options:
        "Fit to image"          – page sized exactly to the image (72 dpi pt scale)
        "A4 (210×297 mm)"       – 595 × 842 pt, image scaled to fit
        "Letter (8.5×11 in)"    – 612 × 792 pt, image scaled to fit
    """
    PAGE_SIZES = {
        "A4 (210×297 mm)":   (595, 842),
        "Letter (8.5×11 in)":(612, 792),
    }
    doc = fitz.open()
    for img_data in image_bytes_list:
        # Normalise to JPEG/PNG via Pillow so fitz can always read it
        pil_img = Image.open(io.BytesIO(img_data)).convert("RGB")
        out_buf = io.BytesIO()
        pil_img.save(out_buf, format="JPEG", quality=92, optimize=True)
        img_bytes_norm = out_buf.getvalue()

        iw, ih = pil_img.size  # pixels

        if page_size in PAGE_SIZES:
            pw, ph = PAGE_SIZES[page_size]
            # Scale to fit, preserving aspect ratio
            scale = min(pw / iw, ph / ih)
            draw_w, draw_h = iw * scale, ih * scale
            x0 = (pw - draw_w) / 2
            y0 = (ph - draw_h) / 2
        else:  # Fit to image – treat 1 px = 1 pt
            pw, ph = float(iw), float(ih)
            x0, y0, draw_w, draw_h = 0.0, 0.0, float(iw), float(ih)

        page = doc.new_page(width=pw, height=ph)
        rect = fitz.Rect(x0, y0, x0 + draw_w, y0 + draw_h)
        page.insert_image(rect, stream=img_bytes_norm)

    buf = doc.tobytes(garbage=4, deflate=True)
    doc.close()
    return buf


# ---------------------------------------------------------------------------
# 21. DOCX → PDF  (LibreOffice with text-only fallback)
# ---------------------------------------------------------------------------

def _append_text_pages(doc: fitz.Document, text: str, width: float = 595, height: float = 842, font_size: int = 11) -> None:
    """Paginate text without interpreting insert_textbox's float as a slice index."""
    page = doc.new_page(width=width, height=height)
    y = 50
    for paragraph in text.replace("\r", "").replace("\t", "    ").split("\n"):
        lines, current = [], ""
        for char in paragraph:
            if current and fitz.get_text_length(current + char, fontname="helv", fontsize=font_size) > width - 100:
                lines.append(current)
                current = ""
            current += char
        lines.append(current)
        for line in lines:
            if y > height - 50:
                page = doc.new_page(width=width, height=height)
                y = 50
            page.insert_text((50, y), line, fontsize=font_size, fontname="helv")
            y += font_size * 1.5


def docx_to_pdf(docx_bytes: bytes) -> bytes | None:
    """
    Convert a .docx file to PDF.
    Tries LibreOffice first, then falls back to a basic text-extraction PDF.
    Returns None only if both paths fail completely.
    """
    import shutil

    # ── LibreOffice path ──────────────────────────────────────────────────
    libreoffice = shutil.which("libreoffice") or shutil.which("soffice")
    if libreoffice:
        with tempfile.TemporaryDirectory() as tmpdir:
            docx_path = os.path.join(tmpdir, "input.docx")
            with open(docx_path, "wb") as fh:
                fh.write(docx_bytes)
            import subprocess
            try:
                subprocess.run(
                    [libreoffice, "--headless", "--convert-to", "pdf",
                     "--outdir", tmpdir, docx_path],
                    check=True, timeout=60,
                    capture_output=True,
                )
                pdf_path = docx_path.replace(".docx", ".pdf")
                if os.path.exists(pdf_path):
                    with open(pdf_path, "rb") as fh:
                        return fh.read()
            except Exception:
                pass  # fall through to text fallback

    # ── Text-extraction fallback ──────────────────────────────────────────
    try:
        from docx import Document as DocxDocument
        doc_obj = DocxDocument(io.BytesIO(docx_bytes))
        paragraphs = [p.text for p in doc_obj.paragraphs if p.text.strip()]
        text = "\n\n".join(paragraphs)

        fitz_doc = fitz.open()
        _append_text_pages(fitz_doc, text)
        buf = fitz_doc.tobytes(garbage=4, deflate=True)
        fitz_doc.close()
        return buf
    except Exception:
        return None


# ---------------------------------------------------------------------------
# 22. PPTX → PDF  (LibreOffice)
# ---------------------------------------------------------------------------

def pptx_to_pdf(pptx_bytes: bytes) -> bytes | None:
    """Convert a .pptx file to PDF using LibreOffice. Returns None if unavailable."""
    import shutil, subprocess

    libreoffice = shutil.which("libreoffice") or shutil.which("soffice")
    if not libreoffice:
        # Minimal text-only fallback via python-pptx
        try:
            from pptx import Presentation
            from pptx.util import Pt
            prs = Presentation(io.BytesIO(pptx_bytes))
            fitz_doc = fitz.open()
            for slide in prs.slides:
                texts = []
                for shape in slide.shapes:
                    if shape.has_text_frame:
                        for para in shape.text_frame.paragraphs:
                            t = para.text.strip()
                            if t:
                                texts.append(t)
                _append_text_pages(fitz_doc, "\n".join(texts), width=720, height=540, font_size=14)
            buf = fitz_doc.tobytes(garbage=4, deflate=True)
            fitz_doc.close()
            return buf
        except Exception:
            return None

    with tempfile.TemporaryDirectory() as tmpdir:
        pptx_path = os.path.join(tmpdir, "input.pptx")
        with open(pptx_path, "wb") as fh:
            fh.write(pptx_bytes)
        try:
            subprocess.run(
                [libreoffice, "--headless", "--convert-to", "pdf",
                 "--outdir", tmpdir, pptx_path],
                check=True, timeout=90, capture_output=True,
            )
            pdf_path = pptx_path.replace(".pptx", ".pdf")
            if os.path.exists(pdf_path):
                with open(pdf_path, "rb") as fh:
                    return fh.read()
        except Exception:
            return None
    return None


# ---------------------------------------------------------------------------
# 23. PDF → Images ZIP
# ---------------------------------------------------------------------------

def pdf_to_images_zip(pdf_bytes: bytes, fmt: str = "png", dpi: int = 144) -> bytes:
    """
    Render every PDF page as an image and return them packed in a ZIP.
    fmt: 'png' or 'jpeg'
    dpi: render resolution
    """
    doc = _bytes_to_pdf(pdf_bytes)
    mat = fitz.Matrix(dpi / 72, dpi / 72)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for i, page in enumerate(doc):
            pix = page.get_pixmap(matrix=mat, alpha=(fmt == "png"))
            img_bytes = pix.tobytes(fmt)
            ext = "jpg" if fmt == "jpeg" else "png"
            zf.writestr(f"page_{i+1:04d}.{ext}", img_bytes)
    doc.close()
    return buf.getvalue()


# ---------------------------------------------------------------------------
# 24. PDF → DOCX  (text extraction)
# ---------------------------------------------------------------------------

def pdf_to_docx(pdf_bytes: bytes) -> bytes:
    """
    Extract text from a PDF and write it into a .docx file.
    Each PDF page becomes a distinct section separated by a page break.
    """
    from docx import Document as DocxDocument
    from docx.shared import Pt, Inches
    from docx.oxml.ns import qn
    from docx.oxml import OxmlElement

    doc_obj = DocxDocument()
    # Set reasonable margins
    for section in doc_obj.sections:
        section.top_margin = Inches(1)
        section.bottom_margin = Inches(1)
        section.left_margin = Inches(1.2)
        section.right_margin = Inches(1.2)

    fitz_doc = _bytes_to_pdf(pdf_bytes)
    for i, page in enumerate(fitz_doc):
        if i > 0:
            # Add page break between PDF pages
            para = doc_obj.add_paragraph()
            run = para.add_run()
            br = OxmlElement("w:br")
            br.set(qn("w:type"), "page")
            run._r.append(br)

        text = page.get_text("text").strip()
        if text:
            para = doc_obj.add_paragraph(f"— Page {i+1} —")
            para.runs[0].bold = True
            para.runs[0].font.size = Pt(10)
            doc_obj.add_paragraph(text)
        else:
            doc_obj.add_paragraph(f"[Page {i+1}: no text content]")

    fitz_doc.close()
    buf = io.BytesIO()
    doc_obj.save(buf)
    return buf.getvalue()
