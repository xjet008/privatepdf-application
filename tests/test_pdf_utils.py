import io
import sys
from pathlib import Path
from unittest.mock import patch

import fitz
import pytest
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NullObject
from docx import Document

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "privatepdf"))
from utils import pdf_utils as pu


def fixture(count=3):
    with fitz.open() as doc:
        for i in range(count):
            doc.new_page().insert_text((40, 50), f"Page {i + 1}: confidential contract")
        doc.set_metadata({"title": "Original", "author": "Private Author"})
        return doc.tobytes()


def test_split_rejects_invalid_ranges():
    data = fixture()
    for ranges in [[(0, 2)], [(3, 1)], [(1, 99)], []]:
        with pytest.raises(ValueError):
            pu.split_pdf_by_range(data, ranges)
    for n in [0, -1, 1.2]:
        with pytest.raises(ValueError):
            pu.split_pdf_every_n(data, n)
    outputs = pu.split_pdf_every_n(data, 2)
    assert [len(PdfReader(io.BytesIO(output)).pages) for output in outputs] == [2, 1]


def test_remove_and_reorder_validate_selection():
    data = fixture()
    with pytest.raises(ValueError):
        pu.remove_pages(data, [0, 1, 2])
    with pytest.raises(ValueError):
        pu.remove_pages(data, [-1])
    with pytest.raises(ValueError):
        pu.reorder_pages(data, [])
    with fitz.open(stream=pu.reorder_pages(data, [2, 0, 2]), filetype="pdf") as out:
        assert out.page_count == 3
        assert "Page 3" in out[0].get_text()


@pytest.mark.parametrize("printing,copying", [(False, False), (True, False), (False, True), (True, True)])
def test_aes256_encryption_applies_permissions(printing, copying):
    encrypted = pu.protect_pdf(fixture(), "test-password", allow_printing=printing, allow_copy=copying)
    reader = PdfReader(io.BytesIO(encrypted))
    assert reader.is_encrypted
    assert reader.trailer["/Encrypt"]["/V"] == 5
    assert reader.decrypt("test-password")
    permissions = int(reader.trailer["/Encrypt"]["/P"])
    assert bool(permissions & 4) is printing
    assert bool(permissions & 16) is copying
    # The previous predictable owner password must not grant owner access.
    assert PdfReader(io.BytesIO(encrypted)).decrypt("test-password_owner") == 0
    assert pu.unlock_pdf(encrypted, "wrong") is None
    unlocked = pu.unlock_pdf(encrypted, "test-password")
    assert not PdfReader(io.BytesIO(unlocked)).is_encrypted


def test_empty_password_rejected():
    with pytest.raises(ValueError):
        pu.protect_pdf(fixture(), "")


def test_compression_preserves_decodable_images_and_text():
    image = Image.effect_noise((500, 500), 60).convert("RGB")
    png = io.BytesIO()
    image.save(png, format="PNG")
    with fitz.open() as doc:
        for _ in range(2):
            page = doc.new_page()
            page.insert_image(fitz.Rect(50, 90, 400, 440), stream=png.getvalue())
            page.insert_text((40, 50), "Retained selectable text")
        original = doc.tobytes()
    result = pu.compress_pdf(original, "low")
    assert len(result) < len(original)
    with fitz.open(stream=result, filetype="pdf") as doc:
        for page in doc:
            assert "Retained selectable text" in page.get_text()
            pix = page.get_pixmap()
            assert pix.width > 0
            xref = page.get_images()[0][0]
            extracted = doc.extract_image(xref)
            decoded = Image.open(io.BytesIO(extracted["image"]))
            assert decoded.width == extracted["width"]
            assert decoded.height == extracted["height"]
            assert decoded.width < 500


def test_diagonal_watermark_works_for_non_quarter_angle():
    result = pu.add_text_watermark(fixture(1), "DRAFT", angle=45)
    with fitz.open(stream=result, filetype="pdf") as doc:
        assert "DRAFT" in doc[0].get_text()
        assert doc[0].get_pixmap().width > 0


def test_image_watermark_opacity_changes_rendered_pixels():
    image = Image.new("RGB", (100, 100), "black")
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    values = []
    for opacity in [0.1, 1]:
        result = pu.add_image_watermark(fixture(1), buf.getvalue(), opacity=opacity)
        with fitz.open(stream=result, filetype="pdf") as doc:
            pix = doc[0].get_pixmap()
            values.append(sum(pix.samples) / len(pix.samples))
    assert values[0] > values[1]


def test_sanitize_removes_javascript_metadata_attachments_hidden_text():
    with fitz.open(stream=fixture(1), filetype="pdf") as doc:
        doc.embfile_add("private.txt", b"private attachment")
        doc[0].insert_text((50, 120), "hidden secret", render_mode=3)
        data = doc.tobytes()
    writer = PdfWriter(clone_from=io.BytesIO(data))
    from pypdf.generic import DictionaryObject, NameObject, TextStringObject
    js_action = DictionaryObject({NameObject("/S"): NameObject("/JavaScript"), NameObject("/JS"): TextStringObject("app.alert('private script')")})
    writer.add_open_action(js_action) if hasattr(writer, "add_open_action") else writer.root_object.__setitem__(NameObject("/OpenAction"), writer._add_object(js_action))
    buf = io.BytesIO()
    writer.write(buf)
    result = pu.sanitize_pdf(buf.getvalue())
    with fitz.open(stream=result, filetype="pdf") as doc:
        assert not doc.metadata.get("title")
        assert doc.embfile_count() == 0
        assert "hidden secret" not in doc[0].get_text()
        assert "confidential contract" in doc[0].get_text()
    reader = PdfReader(io.BytesIO(result))
    names = reader.trailer["/Root"].get("/Names", {})
    # A PDF dictionary null value is semantically the same as an absent key.
    assert "/JavaScript" not in names or isinstance(names["/JavaScript"], NullObject)
    assert b"private script" not in result


def test_compare_detects_added_and_removed_pages():
    added = pu.compare_pdfs(fixture(1), fixture(2))
    assert added["page_diffs"][1]["changed"]
    assert added["page_diffs"][1]["status"] == "added"
    removed = pu.compare_pdfs(fixture(2), fixture(1))
    assert removed["page_diffs"][1]["status"] == "removed"


def test_long_docx_fallback_preserves_last_paragraph():
    word = Document()
    for i in range(180):
        word.add_paragraph(f"Paragraph {i}: This is a business document with many pages.")
    buf = io.BytesIO()
    word.save(buf)
    with patch("shutil.which", return_value=None):
        result = pu.docx_to_pdf(buf.getvalue())
    assert result is not None
    with fitz.open(stream=result, filetype="pdf") as doc:
        assert doc.page_count > 3
        assert "Paragraph 179" in "".join(page.get_text() for page in doc)
