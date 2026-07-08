const checks = [
  "All file processing runs on your local machine — no cloud compute",
  "No analytics, no tracking scripts, no cookies",
  "SHA-256 fingerprints confirm input and output integrity",
  "No account required — open and use immediately",
  "Open source — review every line of code on GitHub",
  "Fully usable offline after the initial page load",
];

export default function Privacy() {
  return (
    <section id="privacy" className="py-20 px-5 border-t border-[var(--color-border)]">
      <div className="mx-auto max-w-5xl grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
        {/* Left */}
        <div>
          <p className="font-mono text-xs text-[var(--color-accent)] uppercase tracking-widest mb-2">Privacy first</p>
          <h2 className="font-bold text-3xl text-[var(--color-foreground)] text-balance leading-tight mb-4">
            Confidential documents stay confidential.
          </h2>
          <p className="text-[var(--color-muted)] text-base leading-relaxed text-pretty">
            Designed from the ground up for users handling sensitive data — legal documents, medical records, financial files, and anything else you would never want to upload to a stranger&apos;s server.
          </p>
        </div>

        {/* Right — checklist */}
        <ul className="flex flex-col gap-3">
          {checks.map((c) => (
            <li key={c} className="flex items-start gap-3 text-sm text-[var(--color-foreground)]">
              <span className="mt-0.5 w-4 h-4 shrink-0 rounded-full bg-[var(--color-accent)]/15 text-[var(--color-accent)] flex items-center justify-center">
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
                  <path d="M1.5 4l2 2 3-3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="leading-snug">{c}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
