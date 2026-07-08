"""
PrivatePDF — A premium, privacy-first, fully offline PDF toolkit.
100% local processing. Zero data leaves your device.
"""

from __future__ import annotations

import io
import os
import sys
import zipfile

import streamlit as st
from PIL import Image

# Make sure utils is importable when running from inside privatepdf/
sys.path.insert(0, os.path.dirname(__file__))
import utils.pdf_utils as pu

# ─────────────────────────────────────────────────────────────────────────────
# Page configuration
# ─────────────────────────────────────────────────────────────────────────────
st.set_page_config(
    page_title="PrivatePDF",
    page_icon="🔒",
    layout="wide",
    initial_sidebar_state="expanded",
)

# ─────────────────────────────────────────────────────────────────────────────
# Custom CSS — teal/cyan palette, rounded cards, calm typography
# ─────────────────────────────────────────────────────────────────────────────
LIGHT_CSS = """
<style>
/* ── Base ── */
:root {
    --teal:      #14b8a6;
    --teal-dark: #0d9488;
    --teal-bg:   #f0fdfa;
    --cyan:      #06b6d4;
    --text:      #0f172a;
    --muted:     #64748b;
    --border:    #e2e8f0;
    --card-bg:   #ffffff;
    --page-bg:   #f8fafc;
    --success:   #10b981;
    --warning:   #f59e0b;
    --danger:    #ef4444;
}
body, .stApp {
    background: var(--page-bg);
    color: var(--text);
    font-family: 'Inter', 'Segoe UI', system-ui, sans-serif;
}
/* ── Hide default Streamlit chrome ── */
#MainMenu, footer, header { visibility: hidden; }
/* ── Sidebar ── */
[data-testid="stSidebar"] {
    background: #ffffff;
    border-right: 1px solid var(--border);
}
[data-testid="stSidebar"] .stMarkdown h3 {
    color: var(--teal-dark);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    margin-bottom: 0.25rem;
}
/* ── Tool cards on Home ── */
.tool-card {
    background: var(--card-bg);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 1.25rem 1.25rem 1rem;
    cursor: pointer;
    transition: box-shadow .15s, transform .1s;
    box-shadow: 0 1px 3px rgba(0,0,0,.05);
}
.tool-card:hover {
    box-shadow: 0 4px 18px rgba(20,184,166,.18);
    transform: translateY(-2px);
}
.tool-card .icon { font-size: 1.8rem; margin-bottom: .5rem; }
.tool-card h4 { font-size: .95rem; font-weight: 600; margin: 0 0 .2rem; color: var(--text); }
.tool-card p  { font-size: .78rem; color: var(--muted); margin: 0; line-height: 1.4; }
/* ── Section headings ── */
.section-title {
    font-size: .65rem;
    font-weight: 700;
    letter-spacing: .1em;
    text-transform: uppercase;
    color: var(--teal-dark);
    margin: 1.5rem 0 .75rem;
    padding-bottom: .3rem;
    border-bottom: 2px solid var(--teal-bg);
}
/* ── Privacy banner ── */
.privacy-badge {
    display: inline-flex;
    align-items: center;
    gap: .4rem;
    background: var(--teal-bg);
    color: var(--teal-dark);
    border: 1px solid #99f6e4;
    border-radius: 999px;
    padding: .3rem .85rem;
    font-size: .78rem;
    font-weight: 600;
}
/* ── Buttons ── */
.stButton > button {
    background: var(--teal);
    color: #fff;
    border: none;
    border-radius: 8px;
    font-weight: 600;
    padding: .45rem 1.2rem;
    transition: background .15s;
}
.stButton > button:hover { background: var(--teal-dark); }
/* ── File uploader ── */
[data-testid="stFileUploader"] {
    border: 2px dashed var(--border);
    border-radius: 12px;
    background: #f8fafc;
}
/* ── Thumbnail grid ── */
.thumb-grid { display: flex; flex-wrap: wrap; gap: .6rem; margin-top: .75rem; }
.thumb-item {
    display: flex; flex-direction: column; align-items: center;
    background: var(--card-bg);
    border: 1.5px solid var(--border);
    border-radius: 8px;
    padding: .4rem;
    font-size: .7rem; color: var(--muted);
    min-width: 80px;
}
.thumb-item img { border-radius: 4px; max-width: 80px; }
</style>
"""

DARK_CSS = """
<style>
:root {
    --teal:      #2dd4bf;
    --teal-dark: #14b8a6;
    --teal-bg:   #0f2724;
    --cyan:      #22d3ee;
    --text:      #f1f5f9;
    --muted:     #94a3b8;
    --border:    #1e293b;
    --card-bg:   #0f172a;
    --page-bg:   #020617;
    --success:   #34d399;
    --warning:   #fbbf24;
    --danger:    #f87171;
}
body, .stApp { background: var(--page-bg) !important; color: var(--text); }
[data-testid="stSidebar"] { background: #0f172a !important; border-right: 1px solid var(--border); }
.tool-card { background: #0f172a; border-color: var(--border); }
.tool-card h4 { color: var(--text); }
[data-testid="stFileUploader"] { background: #0f172a; border-color: var(--border); }
</style>
"""

# ─────────────────────────────────────────────────────────────────────────────
# Session state helpers
# ─────────────────────────────────────────────────────────────────────────────
def init_state() -> None:
    defaults = {
        "active_tool": "Home",
        "dark_mode": False,
    }
    for k, v in defaults.items():
        if k not in st.session_state:
            st.session_state[k] = v


def go_tool(name: str) -> None:
    st.session_state["active_tool"] = name


# ─────────────────────────────────────────────────────────────────────────────
# Tool registry
# ─────────────────────────────────────────────────────────────────────────────
TOOLS: dict[str, dict] = {
    # Organise
    "Merge PDFs":          {"category": "Organize",                   "icon": "🗂"},
    "Split PDF":           {"category": "Organize",                   "icon": "✂️"},
    "Rotate / Reorder":    {"category": "Organize",                   "icon": "🔄"},
    "Remove Pages":        {"category": "Organize",                   "icon": "🗑"},
    # Optimize
    "Compress PDF":        {"category": "Optimize",                   "icon": "📦"},
    "Advanced Compression":{"category": "Optimize",                   "icon": "⚡"},
    # Convert & Extract
    "Extract Text":        {"category": "Convert & Extract",          "icon": "📄"},
    "Extract Tables":      {"category": "Convert & Extract",          "icon": "📊"},
    "Extract Images":      {"category": "Convert & Extract",          "icon": "🖼"},
    "Compare PDFs":        {"category": "Convert & Extract",          "icon": "🔍"},
    # Security & Privacy
    "Protect PDF":         {"category": "Security & Privacy",         "icon": "🔒"},
    "Unlock PDF":          {"category": "Security & Privacy",         "icon": "🔓"},
    "Redact Content":      {"category": "Security & Privacy",         "icon": "⬛"},
    "Sanitize PDF":        {"category": "Security & Privacy",         "icon": "🧹"},
    "Metadata Editor":     {"category": "Security & Privacy",         "icon": "🏷"},
    # Annotate
    "Add Watermark":       {"category": "Annotate",                   "icon": "💧"},
    "Page Numbers":        {"category": "Annotate",                   "icon": "🔢"},
    # OCR & Intelligence
    "OCR PDF":             {"category": "OCR & Intelligence",         "icon": "🔬"},
    "PDF Info":            {"category": "OCR & Intelligence",         "icon": "ℹ️"},
}

CATEGORIES = ["Organize", "Optimize", "Convert & Extract", "Security & Privacy", "Annotate", "OCR & Intelligence"]


# ─────────────────────────────────────────────────────────────────────────────
# Sidebar
# ─────────────────────────────────────────────────────────────────────────────
def render_sidebar() -> None:
    with st.sidebar:
        st.markdown(
            '<div style="display:flex;align-items:center;gap:.5rem;margin-bottom:1.25rem;">'
            '<span style="font-size:1.6rem">🔒</span>'
            '<span style="font-size:1.2rem;font-weight:800;color:#14b8a6;">PrivatePDF</span>'
            '</div>',
            unsafe_allow_html=True,
        )
        st.markdown(
            '<div class="privacy-badge">🛡 100% Local — No uploads, ever</div>',
            unsafe_allow_html=True,
        )
        st.markdown("---")

        # Tool search
        search = st.text_input("Search tools…", placeholder="e.g. compress, OCR", label_visibility="collapsed")

        # Navigation
        if st.button("🏠  Home", use_container_width=True):
            go_tool("Home")

        for cat in CATEGORIES:
            st.markdown(f'<div class="section-title">{cat}</div>', unsafe_allow_html=True)
            for name, meta in TOOLS.items():
                if meta["category"] != cat:
                    continue
                if search and search.lower() not in name.lower():
                    continue
                label = f"{meta['icon']}  {name}"
                active = st.session_state["active_tool"] == name
                if st.button(label, use_container_width=True, key=f"nav_{name}",
                             type="primary" if active else "secondary"):
                    go_tool(name)

        st.markdown("---")
        # Dark mode toggle
        dm = st.toggle("Dark mode", value=st.session_state["dark_mode"])
        st.session_state["dark_mode"] = dm


# ─────────────────────────────────────────────────────────────────────────────
# Home dashboard
# ─────────────────────────────────────────────────────────────────────────────
def render_home() -> None:
    st.markdown(
        '<h1 style="font-size:2rem;font-weight:800;margin-bottom:.25rem;">PrivatePDF</h1>'
        '<p style="color:#64748b;font-size:1rem;margin-bottom:1.5rem;">'
        'A powerful all-in-one PDF toolkit — 100% offline, 100% private.</p>',
        unsafe_allow_html=True,
    )
    st.markdown(
        '<div class="privacy-badge" style="margin-bottom:2rem;">🛡 Everything processes locally on your device. '
        'No files are ever uploaded to any server.</div>',
        unsafe_allow_html=True,
    )

    for cat in CATEGORIES:
        st.markdown(f'<div class="section-title">{cat}</div>', unsafe_allow_html=True)
        tools_in_cat = [(n, m) for n, m in TOOLS.items() if m["category"] == cat]
        cols = st.columns(min(4, len(tools_in_cat)))
        for i, (name, meta) in enumerate(tools_in_cat):
            with cols[i % len(cols)]:
                if st.button(
                    f"{meta['icon']} **{name}**",
                    use_container_width=True,
                    key=f"home_{name}",
                ):
                    go_tool(name)


# ─────────────────────────────────────────────────────────────────────────────
# Shared helpers
# ─────────────────────────────────────────────────────────────────────────────
def upload_pdf(label: str = "Upload PDF", multiple: bool = False, key: str = "pdf_upload"):
    return st.file_uploader(
        label,
        type=["pdf"],
        accept_multiple_files=multiple,
        key=key,
    )


def download_pdf(data: bytes, filename: str = "output.pdf", label: str = "Download PDF") -> None:
    st.download_button(label, data=data, file_name=filename, mime="application/pdf")


def show_thumbs(pdf_bytes: bytes, max_pages: int = 20) -> None:
    with st.spinner("Rendering thumbnails…"):
        thumbs = pu.get_page_thumbnails(pdf_bytes)[:max_pages]
    html = '<div class="thumb-grid">'
    for i, t in enumerate(thumbs):
        import base64
        b64 = base64.b64encode(t).decode()
        html += (
            f'<div class="thumb-item">'
            f'<img src="data:image/png;base64,{b64}" />'
            f'<span>Page {i+1}</span>'
            f'</div>'
        )
    html += "</div>"
    st.markdown(html, unsafe_allow_html=True)


def section(title: str) -> None:
    st.markdown(f'<div class="section-title">{title}</div>', unsafe_allow_html=True)


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Merge PDFs
# ─────────────────────────────────────────────────────────────────────────────
def tool_merge() -> None:
    st.subheader("Merge PDFs")
    files = upload_pdf("Upload PDFs to merge (order matters)", multiple=True, key="merge_up")
    if not files:
        st.info("Upload two or more PDF files to begin.")
        return

    st.markdown(f"**{len(files)} file(s) selected.** They will be merged in the order shown above.")
    if st.button("Merge PDFs", type="primary"):
        with st.spinner("Merging…"):
            data = pu.merge_pdfs([f.read() for f in files])
        st.success(f"Merged {len(files)} PDFs successfully!")
        download_pdf(data, "merged.pdf", "Download Merged PDF")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Split PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_split() -> None:
    st.subheader("Split PDF")
    f = upload_pdf(key="split_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)
    total = info["page_count"]
    st.caption(f"Total pages: **{total}**")

    mode = st.radio("Split mode", ["Page range", "Every N pages", "Single pages"], horizontal=True)

    if mode == "Page range":
        st.caption("Enter ranges as comma-separated pairs, e.g. `1-3, 4-6, 7-10`")
        ranges_input = st.text_input("Page ranges", value=f"1-{total}")
        if st.button("Split", type="primary"):
            try:
                ranges = []
                for part in ranges_input.split(","):
                    a, b = part.strip().split("-")
                    ranges.append((int(a), int(b)))
                results = pu.split_pdf_by_range(pdf_bytes, ranges)
                zipped = _zip_pdfs(results, prefix="part")
                st.success(f"Split into {len(results)} part(s).")
                st.download_button("Download ZIP", data=zipped, file_name="split_parts.zip", mime="application/zip")
            except Exception as e:
                st.error(f"Error: {e}")

    elif mode == "Every N pages":
        n = st.number_input("Pages per chunk", min_value=1, max_value=total, value=min(5, total))
        if st.button("Split", type="primary"):
            results = pu.split_pdf_every_n(pdf_bytes, int(n))
            zipped = _zip_pdfs(results, prefix="chunk")
            st.success(f"Split into {len(results)} chunk(s).")
            st.download_button("Download ZIP", data=zipped, file_name="split_chunks.zip", mime="application/zip")

    else:  # Single pages
        if st.button("Split into single pages", type="primary"):
            with st.spinner("Splitting…"):
                results = pu.split_pdf_single_pages(pdf_bytes)
            zipped = _zip_pdfs(results, prefix="page")
            st.success(f"Split into {len(results)} single-page PDFs.")
            st.download_button("Download ZIP", data=zipped, file_name="single_pages.zip", mime="application/zip")


def _zip_pdfs(pdf_list: list[bytes], prefix: str = "part") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for i, data in enumerate(pdf_list):
            zf.writestr(f"{prefix}_{i+1:04d}.pdf", data)
    return buf.getvalue()


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Compress PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_compress() -> None:
    st.subheader("Compress PDF")
    f = upload_pdf(key="compress_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    original_kb = len(pdf_bytes) / 1024
    st.caption(f"Original size: **{original_kb:.1f} KB**")

    quality = st.select_slider(
        "Compression quality",
        options=["low", "medium", "high"],
        value="medium",
    )
    st.caption(
        {"low": "Aggressive — smallest file, reduced image quality.",
         "medium": "Balanced — good quality, noticeable size reduction.",
         "high": "Minimal — slight reduction, near-original quality."}[quality]
    )

    if st.button("Compress PDF", type="primary"):
        with st.spinner("Compressing…"):
            result = pu.compress_pdf(pdf_bytes, quality=quality)
        new_kb = len(result) / 1024
        saved = max(0, (1 - new_kb / original_kb) * 100)
        st.success(f"Compressed to **{new_kb:.1f} KB** (saved ~{saved:.1f}%)")
        download_pdf(result, "compressed.pdf", "Download Compressed PDF")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Advanced Compression
# ─────────────────────────────────────────────────────────────────────────────
def tool_advanced_compress() -> None:
    st.subheader("Advanced Compression")
    files = upload_pdf("Upload PDF(s) for batch compression", multiple=True, key="adv_compress_up")
    if not files:
        st.info("Upload one or more PDFs to begin.")
        return

    quality = st.select_slider("Quality", options=["low", "medium", "high"], value="medium")
    strip_meta = st.checkbox("Strip metadata", value=True)

    if st.button("Compress All", type="primary"):
        results = []
        prog = st.progress(0)
        for i, f in enumerate(files):
            with st.spinner(f"Processing {f.name}…"):
                data = f.read()
                compressed = pu.compress_pdf(data, quality)
                if strip_meta:
                    compressed = pu.strip_metadata(compressed)
                results.append((f.name, compressed, len(data), len(compressed)))
            prog.progress((i + 1) / len(files))

        # Summary table
        rows = []
        for name, _, orig, new in results:
            rows.append({
                "File": name,
                "Original (KB)": f"{orig/1024:.1f}",
                "Compressed (KB)": f"{new/1024:.1f}",
                "Saved": f"{max(0,(1-new/orig)*100):.1f}%",
            })
        st.table(rows)

        if len(results) == 1:
            download_pdf(results[0][1], "compressed.pdf")
        else:
            zipped = _zip_pdfs([r[1] for r in results], "compressed")
            st.download_button("Download ZIP", data=zipped, file_name="compressed_batch.zip", mime="application/zip")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Rotate / Reorder Pages
# ─────────────────────────────────────────────────────────────────────────────
def tool_rotate_reorder() -> None:
    st.subheader("Rotate & Reorder Pages")
    f = upload_pdf(key="rotate_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)
    total = info["page_count"]

    tab1, tab2 = st.tabs(["Rotate Pages", "Reorder Pages"])

    with tab1:
        pages_input = st.text_input(
            "Pages to rotate (comma-separated, 1-indexed, or 'all')",
            value="all",
        )
        angle = st.radio("Rotation angle", [90, 180, 270], horizontal=True)
        if st.button("Apply Rotation", type="primary", key="rot_btn"):
            if pages_input.strip().lower() == "all":
                indices = list(range(total))
            else:
                try:
                    indices = [int(x.strip()) - 1 for x in pages_input.split(",")]
                except Exception:
                    st.error("Invalid page numbers.")
                    return
            with st.spinner("Rotating…"):
                result = pu.rotate_pages(pdf_bytes, indices, angle)
            st.success(f"Rotated {len(indices)} page(s) by {angle}°.")
            download_pdf(result, "rotated.pdf")
        st.markdown("**Page Preview**")
        show_thumbs(pdf_bytes)

    with tab2:
        st.caption("Enter the new page order as comma-separated 1-indexed page numbers.")
        default_order = ", ".join(str(i + 1) for i in range(total))
        order_input = st.text_input("New page order", value=default_order)
        if st.button("Apply Reorder", type="primary", key="reorder_btn"):
            try:
                new_order = [int(x.strip()) - 1 for x in order_input.split(",")]
            except Exception:
                st.error("Invalid input.")
                return
            with st.spinner("Reordering…"):
                result = pu.reorder_pages(pdf_bytes, new_order)
            st.success("Pages reordered.")
            download_pdf(result, "reordered.pdf")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Remove Pages
# ─────────────────────────────────────────────────────────────────────────────
def tool_remove_pages() -> None:
    st.subheader("Remove Pages")
    f = upload_pdf(key="remove_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)
    total = info["page_count"]
    st.caption(f"Total pages: **{total}**")

    pages_input = st.text_input(
        "Pages to remove (comma-separated or range, e.g. 1, 3, 5-8)",
        value="",
    )
    show_thumbs(pdf_bytes)

    if st.button("Remove Pages", type="primary"):
        if not pages_input.strip():
            st.error("Please enter at least one page number.")
            return
        indices = set()
        for part in pages_input.split(","):
            part = part.strip()
            if "-" in part:
                a, b = part.split("-")
                indices.update(range(int(a) - 1, int(b)))
            else:
                indices.add(int(part) - 1)
        with st.spinner("Removing pages…"):
            result = pu.remove_pages(pdf_bytes, list(indices))
        st.success(f"Removed {len(indices)} page(s). New page count: {pu.get_pdf_info(result)['page_count']}")
        download_pdf(result, "pages_removed.pdf")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Add Watermark
# ─────────────────────────────────────────────────────────────────────────────
def tool_watermark() -> None:
    st.subheader("Add Watermark")
    f = upload_pdf(key="wm_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    wm_type = st.radio("Watermark type", ["Text", "Image"], horizontal=True)

    if wm_type == "Text":
        col1, col2 = st.columns(2)
        with col1:
            text = st.text_input("Watermark text", value="CONFIDENTIAL")
            font_size = st.slider("Font size", 20, 120, 60)
        with col2:
            opacity = st.slider("Opacity", 0.05, 1.0, 0.25, step=0.05)
            angle = st.slider("Angle (degrees)", -180, 180, 45)
        if st.button("Apply Text Watermark", type="primary"):
            with st.spinner("Applying…"):
                result = pu.add_text_watermark(pdf_bytes, text, opacity=opacity, angle=angle, font_size=font_size)
            st.success("Watermark applied!")
            download_pdf(result, "watermarked.pdf")

    else:
        img_file = st.file_uploader("Upload watermark image", type=["png", "jpg", "jpeg", "webp"], key="wm_img")
        if img_file:
            col1, col2 = st.columns(2)
            with col1:
                position = st.selectbox("Position", ["center", "top-left", "top-right", "bottom-left", "bottom-right"])
                opacity = st.slider("Opacity", 0.05, 1.0, 0.3, step=0.05)
            with col2:
                scale = st.slider("Scale (fraction of page)", 0.05, 0.8, 0.3, step=0.05)

            if st.button("Apply Image Watermark", type="primary"):
                with st.spinner("Applying…"):
                    result = pu.add_image_watermark(
                        pdf_bytes, img_file.read(), position=position, opacity=opacity, scale=scale
                    )
                st.success("Watermark applied!")
                download_pdf(result, "watermarked.pdf")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Page Numbers
# ─────────────────────────────────────────────────────────────────────────────
def tool_page_numbers() -> None:
    st.subheader("Add Page Numbers & Header/Footer")
    f = upload_pdf(key="pgnum_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    col1, col2 = st.columns(2)
    with col1:
        position = st.selectbox(
            "Page number position",
            ["bottom-center", "bottom-left", "bottom-right", "top-center", "top-left", "top-right"],
        )
        start_num = st.number_input("Start number", min_value=1, value=1)
        font_size = st.slider("Font size", 6, 20, 10)
    with col2:
        prefix = st.text_input("Prefix", value="")
        suffix = st.text_input("Suffix", value="")
        header_text = st.text_input("Header text (optional)", value="")
        footer_text = st.text_input("Footer text (optional, separate from page number)", value="")

    if st.button("Apply Page Numbers", type="primary"):
        with st.spinner("Adding page numbers…"):
            result = pu.add_page_numbers(
                pdf_bytes,
                position=position,
                font_size=font_size,
                start_number=int(start_num),
                prefix=prefix,
                suffix=suffix,
                header_text=header_text,
                footer_text=footer_text,
            )
        st.success("Page numbers added!")
        download_pdf(result, "numbered.pdf")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Protect PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_protect() -> None:
    st.subheader("Protect PDF with Password")
    files = upload_pdf("Upload PDF(s) to protect", multiple=True, key="protect_up")
    if not files:
        st.info("Upload one or more PDFs to begin.")
        return

    col1, col2 = st.columns(2)
    with col1:
        user_pwd = st.text_input("User password (to open)", type="password")
    with col2:
        owner_pwd = st.text_input("Owner password (optional, for permissions)", type="password")

    allow_print = st.checkbox("Allow printing", value=True)
    allow_copy = st.checkbox("Allow copying text", value=False)

    if st.button("Protect PDF(s)", type="primary"):
        if not user_pwd:
            st.error("Please enter a user password.")
            return
        results = []
        for f in files:
            data = pu.protect_pdf(f.read(), user_pwd, owner_pwd, allow_print, allow_copy)
            results.append((f"protected_{f.name}", data))
        if len(results) == 1:
            st.success("PDF protected!")
            download_pdf(results[0][1], results[0][0])
        else:
            zipped = _zip_named(results)
            st.success(f"Protected {len(results)} PDFs.")
            st.download_button("Download ZIP", data=zipped, file_name="protected_batch.zip", mime="application/zip")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Unlock PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_unlock() -> None:
    st.subheader("Unlock / Remove Password")
    f = upload_pdf(key="unlock_up")
    if not f:
        st.info("Upload a protected PDF.")
        return

    pdf_bytes = f.read()
    pwd = st.text_input("PDF password", type="password")
    if st.button("Unlock PDF", type="primary"):
        if not pwd:
            st.error("Enter the password.")
            return
        with st.spinner("Decrypting…"):
            result = pu.unlock_pdf(pdf_bytes, pwd)
        if result is None:
            st.error("Incorrect password or could not unlock the PDF.")
        else:
            st.success("PDF unlocked!")
            download_pdf(result, "unlocked.pdf")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Redact Content
# ─────────────────────────────────────────────────────────────────────────────
def tool_redact() -> None:
    st.subheader("Redact Sensitive Content")
    st.info("Redactions are permanent and cannot be undone. Always work on a copy.")
    f = upload_pdf(key="redact_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    tab1, tab2 = st.tabs(["Keyword Redaction", "Area Redaction"])

    with tab1:
        st.caption("Enter keywords or phrases — all occurrences will be permanently blacked out.")
        keywords_input = st.text_area("Keywords (one per line)", height=120, placeholder="SSN\nDate of Birth\nconfidential")
        if st.button("Redact Keywords", type="primary", key="kw_redact"):
            kws = [k.strip() for k in keywords_input.splitlines() if k.strip()]
            if not kws:
                st.error("Enter at least one keyword.")
                return
            with st.spinner("Redacting…"):
                result = pu.redact_by_text(pdf_bytes, kws)
            st.success(f"Redacted {len(kws)} keyword(s).")
            download_pdf(result, "redacted.pdf")

    with tab2:
        st.caption("Specify rectangular areas to redact. Coordinates are in PDF points (1 point ≈ 0.35 mm).")
        info = pu.get_pdf_info(pdf_bytes)
        total = info["page_count"]
        page_sel = st.number_input("Page number (1-indexed)", min_value=1, max_value=total, value=1)
        col1, col2, col3, col4 = st.columns(4)
        x0 = col1.number_input("X0 (left)", value=50.0)
        y0 = col2.number_input("Y0 (top)", value=100.0)
        x1 = col3.number_input("X1 (right)", value=300.0)
        y1 = col4.number_input("Y1 (bottom)", value=130.0)
        if st.button("Redact Area", type="primary", key="area_redact"):
            spec = {"page": int(page_sel) - 1, "x0": x0, "y0": y0, "x1": x1, "y1": y1}
            with st.spinner("Redacting…"):
                result = pu.redact_by_rects(pdf_bytes, [spec])
            st.success("Area redacted.")
            download_pdf(result, "redacted.pdf")
        show_thumbs(pdf_bytes, max_pages=total)


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Sanitize PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_sanitize() -> None:
    st.subheader("Sanitize PDF")
    st.info(
        "Sanitization removes hidden data: metadata, JavaScript, embedded files, "
        "annotations, and other non-visible content. Ideal for sharing sensitive documents."
    )
    files = upload_pdf("Upload PDF(s) to sanitize", multiple=True, key="san_up")
    if not files:
        return

    if st.button("Sanitize All", type="primary"):
        results = []
        for f in files:
            with st.spinner(f"Sanitizing {f.name}…"):
                data = pu.sanitize_pdf(f.read())
            results.append((f"sanitized_{f.name}", data))
        if len(results) == 1:
            st.success("PDF sanitized!")
            download_pdf(results[0][1], results[0][0])
        else:
            zipped = _zip_named(results)
            st.success(f"Sanitized {len(results)} PDFs.")
            st.download_button("Download ZIP", data=zipped, file_name="sanitized_batch.zip", mime="application/zip")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Metadata Editor
# ─────────────────────────────────────────────────────────────────────────────
def tool_metadata() -> None:
    st.subheader("Metadata Editor")
    f = upload_pdf(key="meta_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)

    section("Current Metadata")
    meta_fields = ["title", "author", "subject", "creator", "producer", "keywords", "creation_date", "mod_date"]
    for field in meta_fields:
        val = info.get(field, "")
        if val:
            st.text(f"  {field.replace('_', ' ').title()}: {val}")

    st.markdown("---")
    tab1, tab2 = st.tabs(["Edit Metadata", "Strip All Metadata"])

    with tab1:
        col1, col2 = st.columns(2)
        with col1:
            title = st.text_input("Title", value=info.get("title", ""))
            author = st.text_input("Author", value=info.get("author", ""))
            subject = st.text_input("Subject", value=info.get("subject", ""))
        with col2:
            creator = st.text_input("Creator", value=info.get("creator", ""))
            keywords = st.text_input("Keywords", value=info.get("keywords", ""))
        if st.button("Save Metadata", type="primary"):
            new_meta = {
                "title": title, "author": author, "subject": subject,
                "creator": creator, "keywords": keywords,
            }
            with st.spinner("Saving…"):
                result = pu.edit_metadata(pdf_bytes, new_meta)
            st.success("Metadata updated.")
            download_pdf(result, "metadata_edited.pdf")

    with tab2:
        st.warning("This will permanently remove all metadata from the PDF.")
        if st.button("Strip All Metadata", type="primary"):
            with st.spinner("Stripping metadata…"):
                result = pu.strip_metadata(pdf_bytes)
            st.success("All metadata removed.")
            download_pdf(result, "no_metadata.pdf")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Extract Text
# ─────────────────────────────────────────────────────────────────────────────
def tool_extract_text() -> None:
    st.subheader("Extract Text")
    f = upload_pdf(key="ext_text_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    if st.button("Extract Text", type="primary"):
        with st.spinner("Extracting…"):
            text = pu.extract_text(pdf_bytes)
        if not text.strip():
            st.warning("No extractable text found. The PDF may be scanned — try the OCR tool.")
        else:
            st.success(f"Extracted {len(text):,} characters.")
            st.text_area("Extracted Text", value=text, height=400)
            st.download_button("Download as .txt", data=text.encode(), file_name="extracted_text.txt", mime="text/plain")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Extract Tables
# ─────────────────────────────────────────────────────────────────────────────
def tool_extract_tables() -> None:
    st.subheader("Extract Tables to Excel / CSV")
    f = upload_pdf(key="ext_tbl_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    fmt = st.radio("Output format", ["Excel (.xlsx)", "CSV (ZIP)"], horizontal=True)

    if st.button("Extract Tables", type="primary"):
        with st.spinner("Extracting tables…"):
            if "Excel" in fmt:
                result = pu.extract_tables_to_excel(pdf_bytes)
                st.download_button(
                    "Download Excel", data=result,
                    file_name="tables.xlsx",
                    mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                )
            else:
                result = pu.extract_tables_to_csv(pdf_bytes)
                st.download_button("Download ZIP (CSV)", data=result, file_name="tables_csv.zip", mime="application/zip")
        st.success("Table extraction complete.")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Extract Images
# ─────────────────────────────────────────────────────────────────────────────
def tool_extract_images() -> None:
    st.subheader("Extract Images")
    f = upload_pdf(key="ext_img_up")
    if not f:
        st.info("Upload a PDF to begin.")
        return

    pdf_bytes = f.read()
    if st.button("Extract Images", type="primary"):
        with st.spinner("Extracting images…"):
            images = pu.extract_images(pdf_bytes)

        if not images:
            st.warning("No images found in this PDF.")
            return

        st.success(f"Found {len(images)} image(s).")

        # Preview grid
        cols = st.columns(min(4, len(images)))
        for i, img_info in enumerate(images[:16]):
            with cols[i % len(cols)]:
                try:
                    img = Image.open(io.BytesIO(img_info["data"]))
                    st.image(img, caption=f"P{img_info['page']} #{img_info['index']} ({img_info['width']}×{img_info['height']})")
                except Exception:
                    st.caption(f"Image {i+1} (preview unavailable)")

        # Bulk download
        zipped = pu.extract_images_to_zip(pdf_bytes)
        st.download_button("Download All Images (ZIP)", data=zipped, file_name="extracted_images.zip", mime="application/zip")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: Compare PDFs
# ─────────────────────────────────────────────────────────────────────────────
def tool_compare() -> None:
    st.subheader("Compare Two PDFs")
    col1, col2 = st.columns(2)
    with col1:
        fa = st.file_uploader("PDF A (original)", type=["pdf"], key="cmp_a")
    with col2:
        fb = st.file_uploader("PDF B (revised)", type=["pdf"], key="cmp_b")

    if not fa or not fb:
        st.info("Upload both PDFs to compare.")
        return

    if st.button("Compare PDFs", type="primary"):
        with st.spinner("Comparing…"):
            result = pu.compare_pdfs(fa.read(), fb.read())

        st.markdown(f"**Pages — A:** {result['pages_a']} | **B:** {result['pages_b']}")

        if result["metadata_diff"]:
            section("Metadata Differences")
            for k, v in result["metadata_diff"].items():
                st.markdown(f"- **{k}**: `{v['a']}` → `{v['b']}`")
        else:
            st.success("Metadata is identical.")

        changed = [d for d in result["page_diffs"] if d.get("changed")]
        unchanged = len(result["page_diffs"]) - len(changed)
        st.markdown(f"**Pages changed:** {len(changed)} | **Unchanged:** {unchanged}")

        if changed:
            section("Changed Pages")
            for diff in changed[:20]:
                with st.expander(f"Page {diff['page']} — A: {diff['chars_a']} chars, B: {diff['chars_b']} chars"):
                    c1, c2 = st.columns(2)
                    c1.text_area("PDF A", diff["snippet_a"], height=150, key=f"ca_{diff['page']}")
                    c2.text_area("PDF B", diff["snippet_b"], height=150, key=f"cb_{diff['page']}")


# ─────────────────────────────────────────────────────────────────────────────
# Tool: PDF Info
# ─────────────────────────────────────────────────────────────────────────────
def tool_pdf_info() -> None:
    st.subheader("PDF Info & Metadata Viewer")
    f = upload_pdf(key="info_up")
    if not f:
        st.info("Upload a PDF to inspect.")
        return

    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)

    col1, col2, col3 = st.columns(3)
    col1.metric("Pages", info["page_count"])
    col2.metric("File size", f"{len(pdf_bytes)/1024:.1f} KB")
    col3.metric("Encrypted", "Yes" if info["encrypted"] else "No")

    section("Document Properties")
    fields = {
        "Title": "title", "Author": "author", "Subject": "subject",
        "Creator": "creator", "Producer": "producer", "Keywords": "keywords",
        "Creation Date": "creation_date", "Modified Date": "mod_date",
        "Page Size": "page_size",
    }
    for label, key in fields.items():
        val = info.get(key, "")
        if val:
            st.text(f"  {label}: {val}")

    section("Page Thumbnails")
    show_thumbs(pdf_bytes)


# ─────────────────────────────────────────────────────────────────────────────
# Tool: OCR PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_ocr() -> None:
    st.subheader("OCR — Make Scanned PDFs Searchable")
    st.info(
        "Uses PaddleOCR to add an invisible text layer to scanned documents. "
        "The first run will download OCR models (~200 MB) — this only happens once."
    )

    # Check if PaddleOCR is installed
    try:
        from paddleocr import PaddleOCR  # noqa: F401
        paddle_ok = True
    except ImportError:
        paddle_ok = False

    if not paddle_ok:
        st.error(
            "PaddleOCR is not installed in this environment.\n\n"
            "To use OCR, install the dependencies and restart:\n"
            "```bash\npip install paddlepaddle paddleocr\n```"
        )
        return

    files = upload_pdf("Upload PDF(s) to OCR", multiple=True, key="ocr_up")
    if not files:
        return

    col1, col2 = st.columns(2)
    with col1:
        lang_options = {
            "English": "en",
            "Urdu": "ur",
            "Arabic": "ar",
            "French": "fr",
            "German": "de",
            "Spanish": "es",
            "Chinese (Simplified)": "ch",
            "Japanese": "japan",
            "Korean": "korean",
        }
        selected_langs = st.multiselect(
            "OCR Languages",
            options=list(lang_options.keys()),
            default=["English"],
        )
    with col2:
        output_mode = st.radio("Output", ["Searchable PDF", "Plain Text"], horizontal=True)

    if st.button("Run OCR", type="primary"):
        if not selected_langs:
            st.error("Select at least one language.")
            return

        lang_codes = [lang_options[l] for l in selected_langs]
        results = []
        prog = st.progress(0)

        for i, f in enumerate(files):
            with st.spinner(f"OCR processing {f.name}… (this may take a while)"):
                try:
                    out = pu.ocr_pdf(f.read(), languages=lang_codes, output_text=(output_mode == "Plain Text"))
                    results.append((f.name, out))
                except Exception as e:
                    st.error(f"Error processing {f.name}: {e}")
            prog.progress((i + 1) / len(files))

        if not results:
            return

        st.success(f"OCR complete on {len(results)} file(s).")

        if output_mode == "Plain Text":
            for name, text in results:
                with st.expander(name):
                    st.text_area("", value=text, height=300, key=f"ocr_txt_{name}")
                    st.download_button(
                        "Download .txt", data=text.encode(),
                        file_name=name.replace(".pdf", "_ocr.txt"),
                        mime="text/plain", key=f"dl_txt_{name}",
                    )
        else:
            if len(results) == 1:
                download_pdf(results[0][1], results[0][0].replace(".pdf", "_searchable.pdf"))
            else:
                zipped = _zip_named([(n.replace(".pdf", "_searchable.pdf"), d) for n, d in results])
                st.download_button("Download ZIP", data=zipped, file_name="ocr_batch.zip", mime="application/zip")


# ─────────────────────────────────────────────────────────────────────────────
# Utility: named zip
# ─────────────────────────────────────────────────────────────────────────────
def _zip_named(files: list[tuple[str, bytes]]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in files:
            zf.writestr(name, data)
    return buf.getvalue()


# ─────────────────────────────────────────────────────────────────────────────
# Router
# ─────────────────────────────────────────────────────────────────────────────
TOOL_RENDERERS = {
    "Home":               render_home,
    "Merge PDFs":         tool_merge,
    "Split PDF":          tool_split,
    "Compress PDF":       tool_compress,
    "Advanced Compression": tool_advanced_compress,
    "Rotate / Reorder":   tool_rotate_reorder,
    "Remove Pages":       tool_remove_pages,
    "Add Watermark":      tool_watermark,
    "Page Numbers":       tool_page_numbers,
    "Protect PDF":        tool_protect,
    "Unlock PDF":         tool_unlock,
    "Redact Content":     tool_redact,
    "Sanitize PDF":       tool_sanitize,
    "Metadata Editor":    tool_metadata,
    "Extract Text":       tool_extract_text,
    "Extract Tables":     tool_extract_tables,
    "Extract Images":     tool_extract_images,
    "Compare PDFs":       tool_compare,
    "PDF Info":           tool_pdf_info,
    "OCR PDF":            tool_ocr,
}


# ─────────────────────────────────────────────────────────────────────────────
# Main
# ─────────────────────────────────────────────────────────────────────────────
def main() -> None:
    init_state()

    # Inject CSS
    st.markdown(DARK_CSS if st.session_state["dark_mode"] else LIGHT_CSS, unsafe_allow_html=True)

    render_sidebar()

    active = st.session_state.get("active_tool", "Home")
    renderer = TOOL_RENDERERS.get(active, render_home)
    renderer()


if __name__ == "__main__":
    main()
