const features = [
  {
    title: "Zero network requests",
    desc: "All processing runs in Python on your machine. No file ever touches an external server — not even for analytics.",
    icon: (
      <path d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm-1-5h2v2h-2zm0-8h2v6h-2z" fill="currentColor" />
    ),
  },
  {
    title: "SHA-256 verified",
    desc: "Every tool outputs a cryptographic hash of both input and output files, letting you confirm exactly what was processed.",
    icon: (
      <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1zm0 4l7 3.13V11c0 3.97-2.67 7.6-7 8.93C7.67 18.6 5 14.97 5 11V8.13L12 5zm-1 3v5h2V8h-2zm0 6v2h2v-2h-2z" fill="currentColor" />
    ),
  },
  {
    title: "24+ tools, one place",
    desc: "Merge, split, compress, rotate, reorder, watermark, redact, protect, unlock, OCR, convert — the full toolkit.",
    icon: (
      <path d="M4 6h16M4 12h16M4 18h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    ),
  },
  {
    title: "Broad file format support",
    desc: "Convert to and from PDF: DOCX, PPTX, XLSX, JPG, PNG, WEBP, BMP, TIFF, and plain text.",
    icon: (
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8L14 2zm0 0v6h6M10 13h4M10 17h4M8 9h1" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    ),
  },
  {
    title: "Day & Night mode",
    desc: "A clean toggle switches between a bright working mode and a low-light dark theme that reduces eye strain.",
    icon: (
      <>
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  {
    title: "Free & open source",
    desc: "OfflinePDF is free to use. The source is on GitHub — audit it, run it locally, or self-host. No accounts, no paywalls.",
    icon: (
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z" fill="currentColor" />
    ),
  },
];

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-9 h-9 rounded flex items-center justify-center bg-[var(--color-accent)]/10 text-[var(--color-accent)] shrink-0 mb-4">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        {children}
      </svg>
    </div>
  );
}

export default function Features() {
  return (
    <section id="features" className="py-20 px-5 border-t border-[var(--color-border)]">
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="mb-12">
          <p className="font-mono text-xs text-[var(--color-accent)] uppercase tracking-widest mb-2">Why OfflinePDF</p>
          <h2 className="font-bold text-3xl text-[var(--color-foreground)] text-balance max-w-md leading-tight">
            Built for security-conscious users
          </h2>
        </div>

        {/* Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px border border-[var(--color-border)] rounded-lg overflow-hidden">
          {features.map((f) => (
            <div
              key={f.title}
              className="bg-[var(--color-card)] p-6 flex flex-col"
            >
              <Icon>{f.icon}</Icon>
              <h3 className="font-semibold text-sm text-[var(--color-foreground)] mb-2 leading-snug">
                {f.title}
              </h3>
              <p className="text-sm text-[var(--color-muted)] leading-relaxed">
                {f.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
