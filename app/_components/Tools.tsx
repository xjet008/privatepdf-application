const categories = [
  {
    name: "Organise",
    tools: ["Merge PDFs", "Split PDF", "Rotate Pages", "Reorder Pages", "Remove Pages"],
  },
  {
    name: "Optimise",
    tools: ["Compress PDF", "Advanced Compress"],
  },
  {
    name: "Convert to PDF",
    tools: ["Images to PDF", "Word to PDF", "PowerPoint to PDF"],
  },
  {
    name: "PDF to format",
    tools: ["PDF to Images", "PDF to Word", "Extract Text", "Extract Tables", "Extract Images"],
  },
  {
    name: "Security",
    tools: ["Protect PDF", "Unlock PDF", "Redact Text", "Redact Area", "Sanitize", "Edit Metadata"],
  },
  {
    name: "Annotate",
    tools: ["Text Watermark", "Image Watermark", "Page Numbers"],
  },
  {
    name: "Analyse",
    tools: ["Compare PDFs", "PDF Info", "OCR PDF"],
  },
];

export default function Tools() {
  return (
    <section id="tools" className="py-20 px-5 border-t border-[var(--color-border)]">
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="mb-12">
          <p className="font-mono text-xs text-[var(--color-accent)] uppercase tracking-widest mb-2">All tools</p>
          <h2 className="font-bold text-3xl text-[var(--color-foreground)] text-balance leading-tight">
            Everything in one place
          </h2>
        </div>

        <div className="flex flex-col gap-6">
          {categories.map((cat) => (
            <div key={cat.name} className="flex flex-col sm:flex-row gap-3">
              <div className="w-36 shrink-0 pt-0.5">
                <span className="font-mono text-xs font-medium text-[var(--color-muted)] uppercase tracking-wider">
                  {cat.name}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {cat.tools.map((tool) => (
                  <a
                    key={tool}
                    href="/app"
                    className="inline-block rounded border border-[var(--color-border)] bg-[var(--color-card)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)] text-[var(--color-foreground)] text-xs font-medium px-3 py-1.5 transition-colors leading-none"
                  >
                    {tool}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* CTA */}
        <div className="mt-12 flex justify-center">
          <a
            href="/app"
            className="inline-flex items-center gap-2 rounded bg-[var(--color-accent)] hover:bg-[var(--color-accent-dark)] text-white font-semibold text-sm px-8 py-3 transition-colors"
          >
            Open all tools
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M2.5 7h9M8.5 4l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </div>
      </div>
    </section>
  );
}
