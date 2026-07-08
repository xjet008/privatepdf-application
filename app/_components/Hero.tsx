export default function Hero() {
  return (
    <section className="pt-32 pb-20 px-5">
      <div className="mx-auto max-w-5xl">
        {/* Status badge */}
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--color-card)] px-3 py-1 text-xs font-mono text-[var(--color-muted)] mb-8">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          100% offline — no server, no uploads, no tracking
        </div>

        {/* Headline */}
        <h1 className="font-sans font-bold text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.08] tracking-tight text-[var(--color-foreground)] text-balance max-w-3xl mb-5">
          Your files never leave<br />
          <span className="text-[var(--color-accent)]">your device.</span>
        </h1>

        <p className="text-[var(--color-muted)] text-lg leading-relaxed max-w-xl mb-9 text-pretty">
          OfflinePDF is a privacy-first document toolkit. Merge, split, compress, convert, redact, and sign PDFs — entirely in your browser, with SHA-256 verification on every operation.
        </p>

        {/* CTAs */}
        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/app"
            className="inline-flex items-center gap-2 rounded bg-[var(--color-accent)] hover:bg-[var(--color-accent-dark)] text-white font-semibold text-sm px-6 py-3 transition-colors"
          >
            Launch the App
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M2.5 7h9M8.5 4l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
          <a
            href="https://github.com/xjet008/privatepdf-application"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded border border-[var(--color-border)] bg-[var(--color-card)] hover:border-[var(--color-accent)] text-[var(--color-foreground)] font-medium text-sm px-6 py-3 transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
            </svg>
            View on GitHub
          </a>
        </div>

        {/* Stats row */}
        <div className="mt-14 grid grid-cols-3 gap-px border border-[var(--color-border)] rounded-lg overflow-hidden max-w-xl">
          {[
            { value: "24+", label: "PDF tools" },
            { value: "0 bytes", label: "sent to any server" },
            { value: "SHA-256", label: "verified output" },
          ].map(({ value, label }) => (
            <div key={label} className="bg-[var(--color-card)] px-4 py-4">
              <div className="font-mono font-bold text-[var(--color-accent)] text-lg leading-none mb-1">{value}</div>
              <div className="text-xs text-[var(--color-muted)] leading-tight">{label}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
