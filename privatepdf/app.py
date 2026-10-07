"""
PrivatePDF — PDF & document toolkit for a local Python installation.
Processing runs in the Python process; use localhost to keep documents on device.
Made with Love by JET.
"""

from __future__ import annotations

import base64
import hashlib
import io
import os
import sys
import zipfile

import streamlit as st
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
import utils.pdf_utils as pu

# ─────────────────────────────────────────────────────────────────────────────
# Page config  (must be first Streamlit call)
# ─────────────────────────────────────────────────────────────────────────────
st.set_page_config(
    page_title="OfflinePDF",
    page_icon="🔒",
    layout="centered",
    initial_sidebar_state="expanded",
)

# ─────────────────────────────────────────────────────────────────────────────
# Session-state init  — must happen before any widget reads
# ─────────────────────────────────────────────────────────────────────────────
def _init_state() -> None:
    if "active_tool" not in st.session_state:
        st.session_state["active_tool"] = "Home"
    if "dark_mode" not in st.session_state:
        st.session_state["dark_mode"] = False


_init_state()

# ─────────────────────────────────────────────────────────────────────────────
# Theme  — resolved BEFORE any HTML is injected
# ─────────────────────────────────────────────────────────────────────────────
_IS_DARK = st.session_state["dark_mode"]

if _IS_DARK:
    _ACCENT         = "#b7d5ac"
    _ACCENT_DARK    = "#8bb681"
    _ACCENT_GLOW    = "rgba(183,213,172,.18)"
    _TEXT           = "#e5eadf"
    _MUTED          = "#a1b2a6"
    _BORDER         = "#34463a"
    _CARD           = "#1e2e26"
    _PAGE_BG        = "#17241f"
    _SIDEBAR_BG     = "#1e2e26"
    _BADGE_BG       = "#304437"
    _BADGE_BORDER   = "#50674e"
    _SHA_BG         = "#253a2d"
    _SHA_TEXT       = "#a1b2a6"
else:
    _ACCENT         = "#214f40"
    _ACCENT_DARK    = "#173f35"
    _ACCENT_GLOW    = "rgba(33,79,64,.15)"
    _TEXT           = "#253a33"
    _MUTED          = "#717b73"
    _BORDER         = "#e4e5dc"
    _CARD           = "#fffefa"
    _PAGE_BG        = "#f8f7f3"
    _SIDEBAR_BG     = "#fffefa"
    _BADGE_BG       = "#eaf0e7"
    _BADGE_BORDER   = "#ccd7c8"
    _SHA_BG         = "#eeeee4"
    _SHA_TEXT       = "#253a33"

_CSS = f"""
<style>

/* ── Base ─────────────────────────────────────────────────────────────────── */
*, *::before, *::after {{ box-sizing: border-box; }}
html, body, .stApp {{
    font-family: Arial, Helvetica, sans-serif !important;
    background: {_PAGE_BG} !important;
    color: {_TEXT} !important;
}}
#MainMenu, footer, header {{ visibility: hidden; }}
h1, h2, h3 {{ font-family: Georgia, 'Times New Roman', serif !important; }}

/* ── Sidebar ──────────────────────────────────────────────────────────────── */
[data-testid="stSidebar"] {{
    background: {_SIDEBAR_BG} !important;
    border-right: 1px solid {_BORDER};
}}
[data-testid="stSidebar"] > div:first-child {{ padding-top: 0.75rem; }}

section[data-testid="stSidebar"] .stButton > button {{
    text-align: left !important;
    justify-content: flex-start !important;
    font-size: 0.8rem !important;
    padding: 0.32rem 0.75rem !important;
    border-radius: 6px !important;
    border: none !important;
    font-weight: 500 !important;
    transition: background 0.15s !important;
    background: transparent !important;
    color: {_TEXT} !important;
    width: 100% !important;
    margin: 0 !important;
}}
section[data-testid="stSidebar"] .stButton > button.nav-active,
section[data-testid="stSidebar"] .stButton > button[kind="primary"] {{
    background: {_ACCENT} !important;
    color: #fff !important;
}}
section[data-testid="stSidebar"] .stButton > button:hover {{
    background: {_ACCENT_DARK} !important;
    color: #fff !important;
}}

/* Tighten sidebar toggle spacing */
section[data-testid="stSidebar"] [data-testid="stVerticalBlock"] > div {{
    gap: 0 !important;
}}

/* ── Main content ─────────────────────────────────────────────────────────── */
.block-container {{
    padding: 1.5rem 1.75rem 2.5rem !important;
    max-width: 860px !important;
}}

/* ── Hero ─────────────────────────────────────────────────────────────────── */
.hero-title {{
    font-size: 1.8rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: {_TEXT};
    margin: 0 0 0.15rem;
    line-height: 1.15;
}}
.hero-sub {{
    font-size: 0.88rem;
    color: {_MUTED};
    margin: 0 0 1rem;
}}

/* ── Category label ───────────────────────────────────────────────────────── */
.cat-label {{
    font-size: 0.6rem;
    font-weight: 700;
    letter-spacing: .12em;
    text-transform: uppercase;
    color: {_ACCENT};
    margin: 1.4rem 0 0.5rem;
    padding-bottom: 0.3rem;
    border-bottom: 1.5px solid {_BORDER};
}}

/* ── Tool card grid ───────────────────────────────────────────────────────── */
.tool-grid {{
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.55rem;
    margin-bottom: 0.25rem;
}}
@media (max-width: 700px) {{
    .tool-grid {{ grid-template-columns: repeat(2, 1fr); }}
}}
.tool-card {{
    background: {_CARD};
    border: 1px solid {_BORDER};
    border-radius: 10px;
    padding: 0.75rem 0.85rem;
    cursor: pointer;
    transition: box-shadow .15s, transform .12s, border-color .15s;
    display: flex;
    flex-direction: column;
    height: 82px;
    justify-content: flex-start;
    text-decoration: none;
}}
.tool-card:hover {{
    border-color: {_ACCENT};
    box-shadow: 0 3px 14px {_ACCENT_GLOW};
    transform: translateY(-2px);
}}
.tc-name {{
    font-size: 0.78rem;
    font-weight: 600;
    color: {_TEXT};
    margin: 0 0 0.2rem;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}}
.tc-desc {{
    font-size: 0.67rem;
    color: {_MUTED};
    margin: 0;
    line-height: 1.4;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
}}

/* ── Stats row ────────────────────────────────────────────────────────────── */
.stats-row {{
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.55rem;
    margin-bottom: 1rem;
}}
.stat-card {{
    background: {_CARD};
    border: 1px solid {_BORDER};
    border-radius: 10px;
    padding: 0.65rem 0.85rem;
    text-align: center;
}}
.stat-val {{
    font-size: 1.3rem;
    font-weight: 800;
    color: {_ACCENT};
    line-height: 1.1;
}}
.stat-lbl {{
    font-size: 0.62rem;
    color: {_MUTED};
    margin-top: 0.2rem;
    line-height: 1.3;
}}

/* ── Privacy badge ────────────────────────────────────────────────────────── */
.privacy-strip {{
    display: flex;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
    background: {_BADGE_BG};
    border: 1px solid {_BADGE_BORDER};
    border-radius: 8px;
    padding: 0.45rem 0.9rem;
    font-size: 0.72rem;
    font-weight: 500;
    color: {_ACCENT};
    margin-bottom: 1.2rem;
}}
.privacy-strip span {{ display: flex; align-items: center; gap: 0.25rem; }}

/* ── SHA badge ────────────────────────────────────────────────────────────── */
.sha-badge {{
    font-family: 'Courier New', monospace;
    font-size: 0.68rem;
    background: {_SHA_BG};
    color: {_SHA_TEXT};
    border: 1px solid {_BORDER};
    border-radius: 6px;
    padding: 0.4rem 0.65rem;
    word-break: break-all;
    line-height: 1.6;
    margin-top: 0.4rem;
}}

/* ── Section divider ──────────────────────────────────────────────────────── */
.sec-div {{ border: none; border-top: 1px solid {_BORDER}; margin: 0.75rem 0; }}

/* ── Metric cards ─────────────────────────────────────────────────────────── */
[data-testid="stMetric"] {{
    background: {_CARD};
    border: 1px solid {_BORDER};
    border-radius: 10px;
    padding: 0.65rem 0.9rem !important;
}}
[data-testid="stMetricValue"] {{ color: {_TEXT} !important; }}
[data-testid="stMetricLabel"] {{ color: {_MUTED} !important; }}

/* ── Buttons ──────────────────────────────────────────────────────────────── */
.stButton > button[kind="primary"] {{
    background: {_ACCENT} !important;
    color: #fff !important;
    border: none !important;
    border-radius: 7px !important;
    font-weight: 600 !important;
}}
.stButton > button[kind="primary"]:hover {{
    background: {_ACCENT_DARK} !important;
}}

/* ── Inputs / selects ─────────────────────────────────────────────────────── */
[data-testid="stTextInput"] input,
[data-testid="stTextArea"] textarea,
[data-testid="stSelectbox"] div[data-baseweb] {{
    background: {_CARD} !important;
    color: {_TEXT} !important;
    border-color: {_BORDER} !important;
}}

/* ── File uploader ────────────────────────────────────────────────────────── */
[data-testid="stFileUploader"] {{
    border: 2px dashed {_BORDER} !important;
    border-radius: 9px !important;
    background: {_CARD} !important;
}}
[data-testid="stFileUploader"]:focus-within {{
    border-color: {_ACCENT} !important;
}}

/* ── Thumb grid ───────────────────────────────────────────────────────────── */
.thumb-grid {{ display: flex; flex-wrap: wrap; gap: 0.45rem; margin-top: 0.6rem; }}
.thumb-item {{
    display: flex; flex-direction: column; align-items: center;
    background: {_CARD}; border: 1px solid {_BORDER};
    border-radius: 6px; padding: 0.3rem;
    font-size: 0.62rem; color: {_MUTED}; min-width: 68px;
}}
.thumb-item img {{ border-radius: 3px; max-width: 68px; }}

/* ── Toggle (day/night) ───────────────────────────────────────────────────── */
[data-testid="stToggle"] label {{
    font-size: 0.78rem !important;
    color: {_TEXT} !important;
    font-weight: 500 !important;
}}

/* ── Footer ───────────────────────────────────────────────────────────────── */
.app-footer {{
    margin-top: 2.5rem;
    padding-top: 1rem;
    border-top: 1px solid {_BORDER};
    font-size: 0.7rem;
    color: {_MUTED};
    text-align: center;
    line-height: 1.9;
}}
.donate-addr {{
    font-family: 'Courier New', monospace;
    font-size: 0.65rem;
    background: {_SHA_BG};
    border: 1px solid {_BORDER};
    border-radius: 5px;
    padding: 0.2rem 0.45rem;
    display: inline-block;
    margin-top: 0.15rem;
    word-break: break-all;
    color: {_SHA_TEXT};
}}
</style>
"""

st.markdown(_CSS, unsafe_allow_html=True)


# ─────────────────────────────────────────────────────────────────────────────
# Navigation helpers
# ─────────────────────────────────────────────────────────────────────────────
def go_tool(name: str) -> None:
    st.session_state["active_tool"] = name


# ─────────────────────────────────────────────────────────────────────────────
# Tool registry
# ─────────────────────────────────────────────────────────────────────────────
TOOLS: dict[str, dict] = {
    "Merge PDFs":           {"cat": "Organize",          "desc": "Combine multiple PDFs into one"},
    "Split PDF":            {"cat": "Organize",          "desc": "Extract pages or split into chunks"},
    "Rotate & Reorder":     {"cat": "Organize",          "desc": "Rotate or rearrange pages"},
    "Remove Pages":         {"cat": "Organize",          "desc": "Delete unwanted pages permanently"},
    "Compress PDF":         {"cat": "Optimize",          "desc": "Reduce file size, 3 quality modes"},
    "Advanced Compress":    {"cat": "Optimize",          "desc": "Batch compress + metadata strip"},
    "Image to PDF":         {"cat": "Convert to PDF",    "desc": "JPG / PNG / WEBP / TIFF → PDF"},
    "Word to PDF":          {"cat": "Convert to PDF",    "desc": "DOCX → PDF"},
    "PowerPoint to PDF":    {"cat": "Convert to PDF",    "desc": "PPTX → PDF"},
    "PDF to Images":        {"cat": "Convert from PDF",  "desc": "Export pages as PNG / JPEG ZIP"},
    "PDF to Word":          {"cat": "Convert from PDF",  "desc": "Extract text into editable DOCX"},
    "Extract Text":         {"cat": "Extract",           "desc": "Pull all text from a PDF"},
    "Extract Tables":       {"cat": "Extract",           "desc": "Save tables to Excel / CSV"},
    "Extract Images":       {"cat": "Extract",           "desc": "Download embedded images as ZIP"},
    "Compare PDFs":         {"cat": "Extract",           "desc": "Find differences between two PDFs"},
    "Protect PDF":          {"cat": "Security",          "desc": "Encrypt with password (AES-128)"},
    "Unlock PDF":           {"cat": "Security",          "desc": "Remove password protection"},
    "Redact Content":       {"cat": "Security",          "desc": "Permanently black out text/areas"},
    "Sanitize PDF":         {"cat": "Security",          "desc": "Strip metadata, JS, hidden data"},
    "Metadata Editor":      {"cat": "Security",          "desc": "View and edit document metadata"},
    "Add Watermark":        {"cat": "Annotate",          "desc": "Overlay text or image watermark"},
    "Page Numbers":         {"cat": "Annotate",          "desc": "Insert page numbers & header/footer"},
    "OCR PDF":              {"cat": "OCR",               "desc": "Make scanned PDFs searchable"},
    "PDF Info":             {"cat": "OCR",               "desc": "Inspect metadata & properties"},
}

CATEGORIES = [
    "Organize", "Optimize", "Convert to PDF", "Convert from PDF",
    "Extract", "Security", "Annotate", "OCR",
]


# ─────────────────────────────────────────────────────────────────────────────
# SHA-256 helpers
# ─────────────────────────────────────────────────────────────────────────────
def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def show_sha256(data: bytes, label: str = "File") -> None:
    digest = compute_sha256(data)
    st.markdown(
        f'<div class="sha-badge"><strong>SHA-256 ({label})</strong><br>{digest}</div>',
        unsafe_allow_html=True,
    )


def sha256_section(original: bytes, result: bytes) -> None:
    with st.expander("SHA-256 verification — confirm data never left your device", expanded=False):
        st.caption(
            "Cryptographic fingerprints computed entirely on your machine. "
            "If the input hash matches your own checksum, no server ever touched your file."
        )
        c1, c2 = st.columns(2)
        with c1:
            st.markdown(
                f'<div class="sha-badge"><strong>Input</strong><br>{compute_sha256(original)}</div>',
                unsafe_allow_html=True,
            )
        with c2:
            st.markdown(
                f'<div class="sha-badge"><strong>Output</strong><br>{compute_sha256(result)}</div>',
                unsafe_allow_html=True,
            )


# ─────────────────────────────────────────────────────────────────────────────
# Sidebar
# ─────────────────────────────────────────────────────────────────────────────
def render_sidebar() -> None:
    with st.sidebar:
        # Brand
        moon = "🌙" if _IS_DARK else "☀"
        st.markdown(
            f'<div style="padding:0.4rem 0 0.1rem;display:flex;align-items:center;gap:0.5rem;">'
            f'<span style="font-size:1.2rem;">🔒</span>'
            f'<span style="font-size:1.05rem;font-weight:800;color:{_ACCENT};letter-spacing:-0.01em;">OfflinePDF</span>'
            f'</div>',
            unsafe_allow_html=True,
        )
        st.caption("Python processing · run locally for device privacy")

        st.markdown('<hr class="sec-div">', unsafe_allow_html=True)

        # Day / Night toggle — key syncs directly to session_state
        st.toggle(
            "Night mode",
            key="dark_mode",
        )

        st.markdown('<hr class="sec-div">', unsafe_allow_html=True)

        # Search
        search = st.text_input(
            "search", placeholder="Search tools…",
            label_visibility="collapsed", key="tool_search",
        )

        # Home button
        active = st.session_state["active_tool"]
        if st.button(
            "Home",
            use_container_width=True,
            key="nav_home",
            type="primary" if active == "Home" else "secondary",
        ):
            go_tool("Home")

        # Per-category nav
        for cat in CATEGORIES:
            tools_in_cat = [
                (n, m) for n, m in TOOLS.items()
                if m["cat"] == cat and (
                    not search or
                    search.lower() in n.lower() or
                    search.lower() in m["desc"].lower()
                )
            ]
            if not tools_in_cat:
                continue
            st.markdown(f'<div class="cat-label">{cat}</div>', unsafe_allow_html=True)
            for name, _ in tools_in_cat:
                if st.button(
                    name,
                    use_container_width=True,
                    key=f"nav_{name}",
                    type="primary" if active == name else "secondary",
                ):
                    go_tool(name)

        st.markdown('<hr class="sec-div">', unsafe_allow_html=True)

        # Donate
        st.markdown(
            f'<div style="font-size:0.68rem;color:{_MUTED};line-height:1.75;">'
            f'<span style="color:{_ACCENT};font-weight:600;">Support the project</span><br>'
            f'BNB / ETH / BASE:<br>'
            f'<span style="font-family:monospace;font-size:0.62rem;word-break:break-all;color:{_SHA_TEXT};">'
            f'0x89E669616DF9a216C32C8608B6B6fa1F427c436e'
            f'</span><br>'
            f'<em>Made with love by JET</em>'
            f'</div>',
            unsafe_allow_html=True,
        )


# ─────────────────────────────────────────────────────────────────────────────
# Privacy strip
# ─────────────────────────────────────────────────────────────────────────────
def privacy_strip() -> None:
    st.markdown(
        '<div class="privacy-strip">'
        '<span>🔒 Python processing</span>'
        '<span>✔ Run locally for device privacy</span>'
        '<span>✔ No tracking</span>'
        '<span>✔ SHA-256 fingerprints</span>'
        '</div>',
        unsafe_allow_html=True,
    )


# ─────────────────────────────────────────────────────────────────────────────
# Home dashboard
# ─────────────────────────────────────────────────────────────────────────────
def render_home() -> None:
    st.markdown(
        f'<h1 class="hero-title">OfflinePDF</h1>'
        f'<p class="hero-sub">A powerful, privacy-first PDF toolkit. '
        f'Everything runs locally — your files never leave this device.</p>',
        unsafe_allow_html=True,
    )
    privacy_strip()

    # Stats row — fixed-height custom cards (no st.metric sizing quirks)
    st.markdown(
        f'<div class="stats-row">'
        f'<div class="stat-card"><div class="stat-val">{len(TOOLS)}</div><div class="stat-lbl">Tools</div></div>'
        f'<div class="stat-card"><div class="stat-val">10+</div><div class="stat-lbl">File types</div></div>'
        f'<div class="stat-card"><div class="stat-val">0</div><div class="stat-lbl">Bytes sent</div></div>'
        f'<div class="stat-card"><div class="stat-val">0</div><div class="stat-lbl">Stored data</div></div>'
        f'</div>',
        unsafe_allow_html=True,
    )

    # Tool cards — one fixed-height HTML card per tool, 4-column grid
    for cat in CATEGORIES:
        tools_in_cat = [(n, m) for n, m in TOOLS.items() if m["cat"] == cat]
        st.markdown(f'<div class="cat-label">{cat}</div>', unsafe_allow_html=True)

        # Render cards in rows of 4 using Streamlit columns so click events work
        rows = [tools_in_cat[i:i+4] for i in range(0, len(tools_in_cat), 4)]
        for row in rows:
            cols = st.columns(4)
            for col_idx in range(4):
                with cols[col_idx]:
                    if col_idx < len(row):
                        name, meta = row[col_idx]
                        # Invisible button overlay — the HTML card is purely visual,
                        # the real click target is the Streamlit button underneath.
                        st.markdown(
                            f'<div class="tool-card">'
                            f'<div class="tc-name">{name}</div>'
                            f'<div class="tc-desc">{meta["desc"]}</div>'
                            f'</div>',
                            unsafe_allow_html=True,
                        )
                        if st.button(
                            "Open",
                            key=f"home_{name}",
                            use_container_width=True,
                        ):
                            go_tool(name)
                    else:
                        # Empty spacer to keep grid aligned
                        st.markdown('<div style="height:82px;"></div>', unsafe_allow_html=True)

    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# Footer
# ─────────────────────────────────────────────────────────────────────────────
def _footer() -> None:
    st.markdown(
        f'<div class="app-footer">'
        f'OfflinePDF &nbsp;·&nbsp; Made with love by <strong>JET</strong> &nbsp;·&nbsp; '
        f'Processing runs in Python. Use a local installation to keep files on your device.<br>'
        f'Support the project (BNB / ETH / BASE):<br>'
        f'<span class="donate-addr">0x89E669616DF9a216C32C8608B6B6fa1F427c436e</span>'
        f'</div>',
        unsafe_allow_html=True,
    )


# ─────────────────────────────────────────────────────────────────────────────
# Shared helpers
# ─────────────────────────────────────────────────────────────────────────────
def upload_pdf(label: str = "Upload PDF", multiple: bool = False, key: str = "pdf_up"):
    return st.file_uploader(label, type=["pdf"], accept_multiple_files=multiple, key=key)


def upload_files(label: str, filetypes: list[str], multiple: bool = False, key: str = "file_up"):
    return st.file_uploader(label, type=filetypes, accept_multiple_files=multiple, key=key)


def download_pdf(data: bytes, filename: str = "output.pdf", label: str = "Download PDF") -> None:
    st.download_button(label, data=data, file_name=filename, mime="application/pdf")


def show_thumbs(pdf_bytes: bytes, max_pages: int = 20) -> None:
    with st.spinner("Rendering thumbnails…"):
        thumbs = pu.get_page_thumbnails(pdf_bytes)[:max_pages]
    html = '<div class="thumb-grid">'
    for i, t in enumerate(thumbs):
        b64 = base64.b64encode(t).decode()
        html += (
            f'<div class="thumb-item">'
            f'<img src="data:image/png;base64,{b64}" />'
            f'<span>p.{i+1}</span>'
            f'</div>'
        )
    html += "</div>"
    st.markdown(html, unsafe_allow_html=True)


def cat_header(title: str) -> None:
    st.markdown(f'<div class="cat-label">{title}</div>', unsafe_allow_html=True)


def _zip_pdfs(pdf_list: list[bytes], prefix: str = "part") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for i, data in enumerate(pdf_list):
            zf.writestr(f"{prefix}_{i+1:04d}.pdf", data)
    return buf.getvalue()


def _zip_named(files: list[tuple[str, bytes]]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in files:
            zf.writestr(name, data)
    return buf.getvalue()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Merge PDFs
# ─────────────────────────────────────────────────────────────────────────────
def tool_merge() -> None:
    privacy_strip()
    st.subheader("Merge PDFs")
    st.caption("Combine multiple PDF files into one. Files are merged in upload order.")
    files = upload_pdf("Upload PDFs to merge", multiple=True, key="merge_up")
    if not files:
        return
    st.caption(f"{len(files)} file(s) selected.")
    if st.button("Merge PDFs", type="primary"):
        originals = [f.read() for f in files]
        with st.spinner("Merging…"):
            result = pu.merge_pdfs(originals)
        st.success(f"Merged {len(files)} PDFs — {len(result)//1024} KB total.")
        download_pdf(result, "merged.pdf", "Download Merged PDF")
        sha256_section(originals[0], result)
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Split PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_split() -> None:
    privacy_strip()
    st.subheader("Split PDF")
    f = upload_pdf(key="split_up")
    if not f:
        return
    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)
    total = info["page_count"]
    st.caption(f"Total pages: **{total}**")

    mode = st.radio("Split mode", ["Page ranges", "Every N pages", "Single pages"], horizontal=True)
    if mode == "Page ranges":
        st.caption("Comma-separated ranges, e.g. `1-3, 4-6`")
        ranges_input = st.text_input("Page ranges", value=f"1-{total}")
        if st.button("Split", type="primary"):
            try:
                ranges = []
                for part in ranges_input.split(","):
                    a, b = part.strip().split("-")
                    ranges.append((int(a), int(b)))
                results = pu.split_pdf_by_range(pdf_bytes, ranges)
                zipped = _zip_pdfs(results, "part")
                st.success(f"Split into {len(results)} part(s).")
                st.download_button("Download ZIP", data=zipped, file_name="split_parts.zip", mime="application/zip")
                sha256_section(pdf_bytes, zipped)
            except Exception as e:
                st.error(f"Error: {e}")
    elif mode == "Every N pages":
        n = st.number_input("Pages per chunk", min_value=1, max_value=total, value=min(5, total))
        if st.button("Split", type="primary"):
            results = pu.split_pdf_every_n(pdf_bytes, int(n))
            zipped = _zip_pdfs(results, "chunk")
            st.success(f"Split into {len(results)} chunk(s).")
            st.download_button("Download ZIP", data=zipped, file_name="split_chunks.zip", mime="application/zip")
            sha256_section(pdf_bytes, zipped)
    else:
        if st.button("Split into single pages", type="primary"):
            with st.spinner("Splitting…"):
                results = pu.split_pdf_single_pages(pdf_bytes)
            zipped = _zip_pdfs(results, "page")
            st.success(f"{len(results)} single-page PDFs.")
            st.download_button("Download ZIP", data=zipped, file_name="single_pages.zip", mime="application/zip")
            sha256_section(pdf_bytes, zipped)
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Rotate & Reorder
# ─────────────────────────────────────────────────────────────────────────────
def tool_rotate_reorder() -> None:
    privacy_strip()
    st.subheader("Rotate & Reorder Pages")
    f = upload_pdf(key="rotate_up")
    if not f:
        return
    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)
    total = info["page_count"]

    tab1, tab2 = st.tabs(["Rotate", "Reorder"])
    with tab1:
        pages_input = st.text_input("Pages to rotate (comma-separated or 'all')", value="all")
        angle = st.radio("Angle", [90, 180, 270], horizontal=True)
        if st.button("Apply Rotation", type="primary"):
            indices = list(range(total)) if pages_input.strip().lower() == "all" else \
                      [int(x.strip()) - 1 for x in pages_input.split(",")]
            with st.spinner("Rotating…"):
                result = pu.rotate_pages(pdf_bytes, indices, angle)
            st.success(f"Rotated {len(indices)} page(s) by {angle}°.")
            download_pdf(result, "rotated.pdf")
            sha256_section(pdf_bytes, result)
        show_thumbs(pdf_bytes)
    with tab2:
        st.caption("Enter new page order as comma-separated 1-indexed numbers.")
        order_input = st.text_input("New order", value=", ".join(str(i+1) for i in range(total)))
        if st.button("Apply Reorder", type="primary"):
            try:
                new_order = [int(x.strip()) - 1 for x in order_input.split(",")]
                with st.spinner("Reordering…"):
                    result = pu.reorder_pages(pdf_bytes, new_order)
                st.success("Reordered.")
                download_pdf(result, "reordered.pdf")
                sha256_section(pdf_bytes, result)
            except Exception as e:
                st.error(f"Error: {e}")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Remove Pages
# ─────────────────────────────────────────────────────────────────────────────
def tool_remove_pages() -> None:
    privacy_strip()
    st.subheader("Remove Pages")
    f = upload_pdf(key="remove_up")
    if not f:
        return
    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)
    st.caption(f"Total pages: **{info['page_count']}**")
    pages_input = st.text_input("Pages to remove (e.g. 1, 3, 5-8)", value="")
    show_thumbs(pdf_bytes)
    if st.button("Remove Pages", type="primary"):
        if not pages_input.strip():
            st.error("Enter at least one page number.")
            return
        indices: set[int] = set()
        for part in pages_input.split(","):
            part = part.strip()
            if "-" in part:
                a, b = part.split("-")
                indices.update(range(int(a) - 1, int(b)))
            else:
                indices.add(int(part) - 1)
        with st.spinner("Removing…"):
            result = pu.remove_pages(pdf_bytes, list(indices))
        new_count = pu.get_pdf_info(result)["page_count"]
        st.success(f"Removed {len(indices)} page(s). New count: {new_count}.")
        download_pdf(result, "pages_removed.pdf")
        sha256_section(pdf_bytes, result)
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Compress PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_compress() -> None:
    privacy_strip()
    st.subheader("Compress PDF")
    f = upload_pdf(key="compress_up")
    if not f:
        return
    pdf_bytes = f.read()
    orig_kb = len(pdf_bytes) / 1024
    st.metric("Original size", f"{orig_kb:.1f} KB")
    quality = st.select_slider("Quality", options=["low", "medium", "high"], value="medium")
    st.caption({"low": "Aggressive — smallest file.", "medium": "Balanced.", "high": "Minimal loss."}[quality])
    if st.button("Compress", type="primary"):
        with st.spinner("Compressing…"):
            result = pu.compress_pdf(pdf_bytes, quality=quality)
        new_kb = len(result) / 1024
        saved = max(0, (1 - new_kb / orig_kb) * 100)
        col1, col2 = st.columns(2)
        col1.metric("Compressed size", f"{new_kb:.1f} KB")
        col2.metric("Saved", f"{saved:.1f}%")
        download_pdf(result, "compressed.pdf", "Download Compressed PDF")
        sha256_section(pdf_bytes, result)
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Advanced Compress
# ─────────────────────────────────────────────────────────────────────────────
def tool_advanced_compress() -> None:
    privacy_strip()
    st.subheader("Advanced Compression")
    files = upload_pdf("Upload PDF(s)", multiple=True, key="adv_up")
    if not files:
        return
    quality = st.select_slider("Quality", options=["low", "medium", "high"], value="medium")
    strip_meta = st.checkbox("Strip all metadata", value=True)
    if st.button("Compress All", type="primary"):
        results = []
        prog = st.progress(0)
        for i, f in enumerate(files):
            data = f.read()
            compressed = pu.compress_pdf(data, quality)
            if strip_meta:
                compressed = pu.strip_metadata(compressed)
            results.append((f.name, compressed, len(data), len(compressed)))
            prog.progress((i + 1) / len(files))
        rows = [{"File": n, "Before (KB)": f"{o/1024:.1f}", "After (KB)": f"{c/1024:.1f}",
                 "Saved": f"{max(0,(1-c/o)*100):.1f}%"} for n, _, o, c in results]
        st.table(rows)
        if len(results) == 1:
            download_pdf(results[0][1], "compressed.pdf")
        else:
            zipped = _zip_pdfs([r[1] for r in results], "compressed")
            st.download_button("Download ZIP", data=zipped, file_name="compressed_batch.zip", mime="application/zip")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Image to PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_image_to_pdf() -> None:
    privacy_strip()
    st.subheader("Image to PDF")
    st.caption("Convert JPG, PNG, WEBP, BMP, or TIFF images into a single PDF. Each image becomes one page.")
    files = upload_files(
        "Upload images", ["jpg", "jpeg", "png", "webp", "bmp", "tiff", "tif"],
        multiple=True, key="img2pdf_up",
    )
    if not files:
        return
    st.caption(f"{len(files)} image(s) selected.")
    page_size = st.selectbox("Page size", ["Fit to image", "A4 (210×297 mm)", "Letter (8.5×11 in)"])
    if st.button("Convert to PDF", type="primary"):
        with st.spinner("Converting…"):
            result = pu.images_to_pdf([f.read() for f in files], page_size=page_size)
        st.success(f"Created PDF — {len(result)//1024} KB.")
        download_pdf(result, "images.pdf", "Download PDF")
        show_sha256(result, "Output PDF")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Word to PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_word_to_pdf() -> None:
    privacy_strip()
    st.subheader("Word to PDF")
    st.caption("Convert a .docx file to PDF. Uses LibreOffice if available, otherwise extracts text.")
    f = upload_files("Upload .docx", ["docx"], key="docx_up")
    if not f:
        return
    if st.button("Convert to PDF", type="primary"):
        with st.spinner("Converting…"):
            result = pu.docx_to_pdf(f.read())
        if result is None:
            st.error("Conversion failed.")
        else:
            st.success(f"Converted — {len(result)//1024} KB.")
            download_pdf(result, f.name.replace(".docx", ".pdf"), "Download PDF")
            show_sha256(result, "Output PDF")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: PowerPoint to PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_pptx_to_pdf() -> None:
    privacy_strip()
    st.subheader("PowerPoint to PDF")
    st.caption("Convert a .pptx file to PDF.")
    f = upload_files("Upload .pptx", ["pptx"], key="pptx_up")
    if not f:
        return
    if st.button("Convert to PDF", type="primary"):
        with st.spinner("Converting…"):
            result = pu.pptx_to_pdf(f.read())
        if result is None:
            st.error("Conversion failed. LibreOffice is not available in this environment.")
        else:
            st.success(f"Converted — {len(result)//1024} KB.")
            download_pdf(result, f.name.replace(".pptx", ".pdf"), "Download PDF")
            show_sha256(result, "Output PDF")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: PDF to Images
# ─────────────────────────────────────────────────────────────────────────────
def tool_pdf_to_images() -> None:
    privacy_strip()
    st.subheader("PDF to Images")
    st.caption("Export every page as a PNG or JPEG image, packed into a ZIP archive.")
    f = upload_pdf(key="pdf2img_up")
    if not f:
        return
    pdf_bytes = f.read()
    col1, col2 = st.columns(2)
    with col1:
        fmt = st.selectbox("Image format", ["PNG", "JPEG"])
    with col2:
        dpi = st.select_slider("DPI", options=[72, 96, 144, 200, 300], value=144)
    if st.button("Export Images", type="primary"):
        with st.spinner("Rendering pages…"):
            result_zip = pu.pdf_to_images_zip(pdf_bytes, fmt=fmt.lower(), dpi=dpi)
        info = pu.get_pdf_info(pdf_bytes)
        st.success(f"Exported {info['page_count']} page(s) as {fmt}.")
        st.download_button("Download ZIP", data=result_zip, file_name="pages.zip", mime="application/zip")
        sha256_section(pdf_bytes, result_zip)
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: PDF to Word
# ─────────────────────────────────────────────────────────────────────────────
def tool_pdf_to_word() -> None:
    privacy_strip()
    st.subheader("PDF to Word (DOCX)")
    st.caption("Extract text from a PDF and save it as an editable .docx file.")
    f = upload_pdf(key="pdf2word_up")
    if not f:
        return
    pdf_bytes = f.read()
    if st.button("Convert to DOCX", type="primary"):
        with st.spinner("Extracting…"):
            result = pu.pdf_to_docx(pdf_bytes)
        st.success("Conversion complete.")
        st.download_button(
            "Download DOCX", data=result,
            file_name="extracted.docx",
            mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        show_sha256(result, "Output DOCX")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Extract Text
# ─────────────────────────────────────────────────────────────────────────────
def tool_extract_text() -> None:
    privacy_strip()
    st.subheader("Extract Text")
    f = upload_pdf(key="ext_txt_up")
    if not f:
        return
    pdf_bytes = f.read()
    if st.button("Extract", type="primary"):
        with st.spinner("Extracting…"):
            text = pu.extract_text(pdf_bytes)
        if not text.strip():
            st.warning("No extractable text found — try the OCR tool for scanned documents.")
        else:
            st.success(f"{len(text):,} characters extracted.")
            st.text_area("Text", value=text, height=360)
            st.download_button("Download .txt", data=text.encode(), file_name="extracted.txt", mime="text/plain")
            show_sha256(pdf_bytes, "Input PDF")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Extract Tables
# ─────────────────────────────────────────────────────────────────────────────
def tool_extract_tables() -> None:
    privacy_strip()
    st.subheader("Extract Tables")
    f = upload_pdf(key="ext_tbl_up")
    if not f:
        return
    pdf_bytes = f.read()
    fmt = st.radio("Output format", ["Excel (.xlsx)", "CSV (ZIP)"], horizontal=True)
    if st.button("Extract Tables", type="primary"):
        with st.spinner("Extracting tables…"):
            if "Excel" in fmt:
                result = pu.extract_tables_to_excel(pdf_bytes)
                st.download_button(
                    "Download Excel", data=result, file_name="tables.xlsx",
                    mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                )
            else:
                result = pu.extract_tables_to_csv(pdf_bytes)
                st.download_button("Download ZIP", data=result, file_name="tables.zip", mime="application/zip")
        st.success("Extraction complete.")
        show_sha256(pdf_bytes, "Input PDF")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Extract Images
# ─────────────────────────────────────────────────────────────────────────────
def tool_extract_images() -> None:
    privacy_strip()
    st.subheader("Extract Images")
    f = upload_pdf(key="ext_img_up")
    if not f:
        return
    pdf_bytes = f.read()
    if st.button("Extract Images", type="primary"):
        with st.spinner("Extracting…"):
            images = pu.extract_images(pdf_bytes)
        if not images:
            st.warning("No embedded images found.")
            return
        st.success(f"Found {len(images)} image(s).")
        cols = st.columns(min(4, len(images)))
        for i, img_info in enumerate(images[:12]):
            with cols[i % len(cols)]:
                try:
                    img = Image.open(io.BytesIO(img_info["data"]))
                    st.image(img, caption=f"p{img_info['page']} #{img_info['index']}")
                except Exception:
                    st.caption(f"Image {i+1}")
        zipped = pu.extract_images_to_zip(pdf_bytes)
        st.download_button("Download All (ZIP)", data=zipped, file_name="images.zip", mime="application/zip")
        show_sha256(pdf_bytes, "Input PDF")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Compare PDFs
# ─────────────────────────────────────────────────────────────────────────────
def tool_compare() -> None:
    privacy_strip()
    st.subheader("Compare Two PDFs")
    c1, c2 = st.columns(2)
    with c1:
        fa = st.file_uploader("PDF A (original)", type=["pdf"], key="cmp_a")
    with c2:
        fb = st.file_uploader("PDF B (revised)", type=["pdf"], key="cmp_b")
    if not fa or not fb:
        return
    if st.button("Compare", type="primary"):
        bytes_a, bytes_b = fa.read(), fb.read()
        with st.spinner("Comparing…"):
            result = pu.compare_pdfs(bytes_a, bytes_b)
        st.markdown(f"**Pages — A:** {result['pages_a']}  |  **B:** {result['pages_b']}")
        if result["metadata_diff"]:
            cat_header("Metadata Differences")
            for k, v in result["metadata_diff"].items():
                st.markdown(f"- **{k}**: `{v['a']}` → `{v['b']}`")
        changed = [d for d in result["page_diffs"] if d.get("changed")]
        st.markdown(f"**Changed pages:** {len(changed)}  |  **Unchanged:** {len(result['page_diffs']) - len(changed)}")
        for diff in changed[:20]:
            with st.expander(f"Page {diff['page']} — {diff['chars_a']} chars vs {diff['chars_b']} chars"):
                cc1, cc2 = st.columns(2)
                cc1.text_area("PDF A", diff["snippet_a"], height=140, key=f"ca_{diff['page']}")
                cc2.text_area("PDF B", diff["snippet_b"], height=140, key=f"cb_{diff['page']}")
        with st.expander("SHA-256 fingerprints"):
            show_sha256(bytes_a, "PDF A")
            show_sha256(bytes_b, "PDF B")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Protect PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_protect() -> None:
    privacy_strip()
    st.subheader("Protect PDF with Password")
    files = upload_pdf("Upload PDF(s)", multiple=True, key="protect_up")
    if not files:
        return
    c1, c2 = st.columns(2)
    user_pwd  = c1.text_input("User password (to open)", type="password")
    owner_pwd = c2.text_input("Owner password (optional)", type="password")
    allow_print = st.checkbox("Allow printing", value=True)
    allow_copy  = st.checkbox("Allow copying text", value=False)
    if st.button("Protect", type="primary"):
        if not user_pwd:
            st.error("Enter a user password.")
            return
        results = []
        for f in files:
            data = f.read()
            protected = pu.protect_pdf(data, user_pwd, owner_pwd, allow_print, allow_copy)
            results.append((f"protected_{f.name}", protected, data))
        if len(results) == 1:
            st.success("PDF protected.")
            download_pdf(results[0][1], results[0][0])
            sha256_section(results[0][2], results[0][1])
        else:
            zipped = _zip_named([(n, d) for n, d, _ in results])
            st.success(f"Protected {len(results)} PDFs.")
            st.download_button("Download ZIP", data=zipped, file_name="protected.zip", mime="application/zip")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Unlock PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_unlock() -> None:
    privacy_strip()
    st.subheader("Unlock / Remove Password")
    f = upload_pdf(key="unlock_up")
    if not f:
        return
    pdf_bytes = f.read()
    pwd = st.text_input("PDF password", type="password")
    if st.button("Unlock", type="primary"):
        if not pwd:
            st.error("Enter the password.")
            return
        with st.spinner("Decrypting…"):
            result = pu.unlock_pdf(pdf_bytes, pwd)
        if result is None:
            st.error("Incorrect password or could not unlock.")
        else:
            st.success("PDF unlocked.")
            download_pdf(result, "unlocked.pdf")
            sha256_section(pdf_bytes, result)
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Redact Content
# ─────────────────────────────────────────────────────────────────────────────
def tool_redact() -> None:
    privacy_strip()
    st.subheader("Redact Sensitive Content")
    st.warning("Redactions are permanent and cannot be undone.")
    f = upload_pdf(key="redact_up")
    if not f:
        return
    pdf_bytes = f.read()
    tab1, tab2 = st.tabs(["Keyword Redaction", "Area Redaction"])
    with tab1:
        keywords_input = st.text_area(
            "Keywords to redact (one per line)", height=110,
            placeholder="SSN\nDate of Birth\nCONFIDENTIAL",
        )
        if st.button("Redact Keywords", type="primary", key="kw_btn"):
            kws = [k.strip() for k in keywords_input.splitlines() if k.strip()]
            if not kws:
                st.error("Enter at least one keyword.")
                return
            with st.spinner("Redacting…"):
                result = pu.redact_by_text(pdf_bytes, kws)
            st.success(f"Redacted {len(kws)} keyword(s).")
            download_pdf(result, "redacted.pdf")
            sha256_section(pdf_bytes, result)
    with tab2:
        info = pu.get_pdf_info(pdf_bytes)
        page_sel = st.number_input("Page (1-indexed)", min_value=1, max_value=info["page_count"], value=1)
        c1, c2, c3, c4 = st.columns(4)
        x0 = c1.number_input("X0", value=50.0)
        y0 = c2.number_input("Y0", value=100.0)
        x1 = c3.number_input("X1", value=300.0)
        y1 = c4.number_input("Y1", value=130.0)
        if st.button("Redact Area", type="primary", key="area_btn"):
            spec = {"page": int(page_sel) - 1, "x0": x0, "y0": y0, "x1": x1, "y1": y1}
            with st.spinner("Redacting…"):
                result = pu.redact_by_rects(pdf_bytes, [spec])
            st.success("Area redacted.")
            download_pdf(result, "redacted.pdf")
            sha256_section(pdf_bytes, result)
        show_thumbs(pdf_bytes, max_pages=info["page_count"])
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Sanitize PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_sanitize() -> None:
    privacy_strip()
    st.subheader("Sanitize PDF")
    st.caption("Removes metadata, JavaScript, embedded files, annotations, and all hidden data.")
    files = upload_pdf("Upload PDF(s)", multiple=True, key="san_up")
    if not files:
        return
    if st.button("Sanitize All", type="primary"):
        results = []
        for f in files:
            data = f.read()
            with st.spinner(f"Sanitizing {f.name}…"):
                clean = pu.sanitize_pdf(data)
            results.append((f"sanitized_{f.name}", clean, data))
        if len(results) == 1:
            st.success("PDF sanitized.")
            download_pdf(results[0][1], results[0][0])
            sha256_section(results[0][2], results[0][1])
        else:
            zipped = _zip_named([(n, d) for n, d, _ in results])
            st.success(f"Sanitized {len(results)} PDFs.")
            st.download_button("Download ZIP", data=zipped, file_name="sanitized.zip", mime="application/zip")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Metadata Editor
# ─────────────────────────────────────────────────────────────────────────────
def tool_metadata() -> None:
    privacy_strip()
    st.subheader("Metadata Editor")
    f = upload_pdf(key="meta_up")
    if not f:
        return
    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)
    cat_header("Current Metadata")
    for field in ["title", "author", "subject", "creator", "producer", "keywords", "creation_date", "mod_date"]:
        val = info.get(field, "")
        if val:
            st.text(f"  {field.replace('_', ' ').title()}: {val}")
    st.markdown('<hr class="sec-div">', unsafe_allow_html=True)
    tab1, tab2 = st.tabs(["Edit", "Strip All"])
    with tab1:
        c1, c2 = st.columns(2)
        title    = c1.text_input("Title",   value=info.get("title", ""))
        author   = c2.text_input("Author",  value=info.get("author", ""))
        subject  = c1.text_input("Subject", value=info.get("subject", ""))
        creator  = c2.text_input("Creator", value=info.get("creator", ""))
        keywords = st.text_input("Keywords", value=info.get("keywords", ""))
        if st.button("Save Metadata", type="primary"):
            with st.spinner("Saving…"):
                result = pu.edit_metadata(pdf_bytes, {
                    "title": title, "author": author,
                    "subject": subject, "creator": creator,
                    "keywords": keywords,
                })
            st.success("Metadata updated.")
            download_pdf(result, "metadata_edited.pdf")
            sha256_section(pdf_bytes, result)
    with tab2:
        st.warning("All metadata will be permanently removed.")
        if st.button("Strip All Metadata", type="primary"):
            with st.spinner("Stripping…"):
                result = pu.strip_metadata(pdf_bytes)
            st.success("Metadata stripped.")
            download_pdf(result, "no_metadata.pdf")
            sha256_section(pdf_bytes, result)
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Add Watermark
# ─────────────────────────────────────────────────────────────────────────────
def tool_watermark() -> None:
    privacy_strip()
    st.subheader("Add Watermark")
    f = upload_pdf(key="wm_up")
    if not f:
        return
    pdf_bytes = f.read()
    wm_type = st.radio("Type", ["Text", "Image"], horizontal=True)
    if wm_type == "Text":
        c1, c2 = st.columns(2)
        text      = c1.text_input("Text", value="CONFIDENTIAL")
        font_size = c1.slider("Font size", 20, 120, 60)
        opacity   = c2.slider("Opacity", 0.05, 1.0, 0.25, step=0.05)
        angle     = c2.slider("Angle", -180, 180, 45)
        if st.button("Apply Watermark", type="primary"):
            with st.spinner("Applying…"):
                result = pu.add_text_watermark(pdf_bytes, text, opacity=opacity, angle=angle, font_size=font_size)
            st.success("Watermark applied.")
            download_pdf(result, "watermarked.pdf")
            sha256_section(pdf_bytes, result)
    else:
        img_file = st.file_uploader("Upload watermark image", type=["png", "jpg", "jpeg", "webp"], key="wm_img")
        if img_file:
            c1, c2 = st.columns(2)
            position = c1.selectbox("Position", ["center", "top-left", "top-right", "bottom-left", "bottom-right"])
            opacity  = c1.slider("Opacity", 0.05, 1.0, 0.3, step=0.05)
            scale    = c2.slider("Scale", 0.05, 0.8, 0.3, step=0.05)
            if st.button("Apply Watermark", type="primary"):
                with st.spinner("Applying…"):
                    result = pu.add_image_watermark(
                        pdf_bytes, img_file.read(),
                        position=position, opacity=opacity, scale=scale,
                    )
                st.success("Watermark applied.")
                download_pdf(result, "watermarked.pdf")
                sha256_section(pdf_bytes, result)
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: Page Numbers
# ─────────────────────────────────────────────────────────────────────────────
def tool_page_numbers() -> None:
    privacy_strip()
    st.subheader("Page Numbers & Header/Footer")
    f = upload_pdf(key="pgnum_up")
    if not f:
        return
    pdf_bytes = f.read()
    c1, c2 = st.columns(2)
    position   = c1.selectbox("Number position",
        ["bottom-center", "bottom-left", "bottom-right", "top-center", "top-left", "top-right"])
    start_num  = c1.number_input("Start number", min_value=1, value=1)
    font_size  = c1.slider("Font size", 6, 20, 10)
    prefix      = c2.text_input("Prefix", value="")
    suffix      = c2.text_input("Suffix", value="")
    header_text = c2.text_input("Header text (optional)", value="")
    footer_text = c2.text_input("Footer text (optional)", value="")
    if st.button("Apply", type="primary"):
        with st.spinner("Adding page numbers…"):
            result = pu.add_page_numbers(
                pdf_bytes, position=position, font_size=font_size,
                start_number=int(start_num), prefix=prefix, suffix=suffix,
                header_text=header_text, footer_text=footer_text,
            )
        st.success("Page numbers added.")
        download_pdf(result, "numbered.pdf")
        sha256_section(pdf_bytes, result)
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: OCR PDF
# ─────────────────────────────────────────────────────────────────────────────
def tool_ocr() -> None:
    privacy_strip()
    st.subheader("OCR — Make Scanned PDFs Searchable")
    try:
        from paddleocr import PaddleOCR  # noqa: F401
        paddle_ok = True
    except ImportError:
        paddle_ok = False
    if not paddle_ok:
        st.error("PaddleOCR is not installed. Use: pip install -r privatepdf/requirements-ocr.txt. Models may need downloading before offline use.")
        return
    files = upload_pdf("Upload PDF(s)", multiple=True, key="ocr_up")
    if not files:
        return
    lang_opts = {
        "English": "en", "Arabic": "ar", "French": "fr", "German": "de",
        "Spanish": "es", "Chinese (Simplified)": "ch", "Japanese": "japan", "Korean": "korean",
    }
    c1, c2 = st.columns(2)
    selected = c1.selectbox("Language model", list(lang_opts.keys()))
    out_mode = c2.radio("Output", ["Searchable PDF", "Plain Text"], horizontal=True)
    if st.button("Run OCR", type="primary"):
        if not selected:
            st.error("Select at least one language.")
            return
        lang_codes = [lang_opts[selected]]
        results = []
        prog = st.progress(0)
        for i, f in enumerate(files):
            data = f.read()
            with st.spinner(f"OCR: {f.name}…"):
                try:
                    out = pu.ocr_pdf(data, languages=lang_codes, output_text=(out_mode == "Plain Text"))
                    results.append((f.name, out, data))
                except Exception as e:
                    st.error(f"Error: {f.name}: {e}")
            prog.progress((i + 1) / len(files))
        if not results:
            return
        st.success(f"OCR complete on {len(results)} file(s).")
        if out_mode == "Plain Text":
            for name, text, _ in results:
                with st.expander(name):
                    st.text_area("", value=text, height=280, key=f"ocr_{name}")
                    st.download_button(
                        "Download .txt", data=text.encode(),
                        file_name=name.replace(".pdf", "_ocr.txt"),
                        mime="text/plain", key=f"dl_{name}",
                    )
        else:
            if len(results) == 1:
                download_pdf(results[0][1], results[0][0].replace(".pdf", "_searchable.pdf"))
                sha256_section(results[0][2], results[0][1])
            else:
                zipped = _zip_named([(n.replace(".pdf", "_searchable.pdf"), d) for n, d, _ in results])
                st.download_button("Download ZIP", data=zipped, file_name="ocr_batch.zip", mime="application/zip")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# TOOL: PDF Info
# ─────────────────────────────────────────────────────────────────────────────
def tool_pdf_info() -> None:
    privacy_strip()
    st.subheader("PDF Info")
    f = upload_pdf(key="info_up")
    if not f:
        return
    pdf_bytes = f.read()
    info = pu.get_pdf_info(pdf_bytes)
    c1, c2, c3 = st.columns(3)
    c1.metric("Pages", info["page_count"])
    c2.metric("Size", f"{len(pdf_bytes)/1024:.1f} KB")
    c3.metric("Encrypted", "Yes" if info["encrypted"] else "No")
    cat_header("Document Properties")
    fields = {
        "Title": "title", "Author": "author", "Subject": "subject",
        "Creator": "creator", "Producer": "producer", "Keywords": "keywords",
        "Created": "creation_date", "Modified": "mod_date", "Page Size": "page_size",
    }
    for label, key in fields.items():
        val = info.get(key, "")
        if val:
            st.text(f"  {label}: {val}")
    cat_header("Page Thumbnails")
    show_thumbs(pdf_bytes)
    show_sha256(pdf_bytes, "This file")
    _footer()


# ─────────────────────────────────────────────────────────────────────────────
# Router
# ─────────────────────────────────────────────────────────────────────────────
TOOL_RENDERERS = {
    "Home":              render_home,
    "Merge PDFs":        tool_merge,
    "Split PDF":         tool_split,
    "Rotate & Reorder":  tool_rotate_reorder,
    "Remove Pages":      tool_remove_pages,
    "Compress PDF":      tool_compress,
    "Advanced Compress": tool_advanced_compress,
    "Image to PDF":      tool_image_to_pdf,
    "Word to PDF":       tool_word_to_pdf,
    "PowerPoint to PDF": tool_pptx_to_pdf,
    "PDF to Images":     tool_pdf_to_images,
    "PDF to Word":       tool_pdf_to_word,
    "Extract Text":      tool_extract_text,
    "Extract Tables":    tool_extract_tables,
    "Extract Images":    tool_extract_images,
    "Compare PDFs":      tool_compare,
    "Protect PDF":       tool_protect,
    "Unlock PDF":        tool_unlock,
    "Redact Content":    tool_redact,
    "Sanitize PDF":      tool_sanitize,
    "Metadata Editor":   tool_metadata,
    "Add Watermark":     tool_watermark,
    "Page Numbers":      tool_page_numbers,
    "OCR PDF":           tool_ocr,
    "PDF Info":          tool_pdf_info,
}


# ─────────────────────────────────────────────────────────────────────────────
# Main
# ─────────────────────────────────────────────────────────────────────────────
def main() -> None:
    render_sidebar()
    active = st.session_state.get("active_tool", "Home")
    renderer = TOOL_RENDERERS.get(active, render_home)
    try:
        renderer()
    except Exception as error:
        st.error(f"Unable to process this document: {error}")
        st.info("Check the file, page selection, and tool settings. Your original file is unchanged.")


if __name__ == "__main__":
    main()
