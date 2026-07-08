"use client";

const WALLET = "0x89E669616DF9a216C32C8608B6B6fa1F427c436e";
const NETWORKS = ["BNB", "ETH", "BASE"];

export default function Footer() {
  return (
    <footer className="border-t border-[var(--color-border)] py-10 px-5">
      <div className="mx-auto max-w-5xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        {/* Left */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="flex items-center justify-center w-6 h-6 rounded bg-[var(--color-accent)] text-white shrink-0">
              <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <rect x="2" y="1" width="7" height="9" rx="1" stroke="currentColor" strokeWidth="1.5" />
                <path d="M5 11h5a1 1 0 0 0 1-1V4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </span>
            <span className="font-semibold text-sm text-[var(--color-foreground)]">OfflinePDF</span>
          </div>
          <p className="text-xs text-[var(--color-muted)] mt-1">
            Made with love by <span className="text-[var(--color-foreground)] font-medium">JET</span>
          </p>
          <p className="text-xs text-[var(--color-muted)]">Free, open source, and always offline.</p>
        </div>

        {/* Donate */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <p className="text-xs font-mono text-[var(--color-muted)] uppercase tracking-wider">Support development</p>
          <div className="flex items-center gap-2 flex-wrap">
            {NETWORKS.map((n) => (
              <span
                key={n}
                className="rounded border border-[var(--color-border)] px-2 py-0.5 text-xs font-mono text-[var(--color-muted)]"
              >
                {n}
              </span>
            ))}
          </div>
          <button
            onClick={() => navigator.clipboard.writeText(WALLET).catch(() => undefined)}
            title="Copy wallet address"
            className="flex items-center gap-2 group cursor-pointer"
          >
            <span className="font-mono text-xs text-[var(--color-foreground)] truncate max-w-[18rem] group-hover:text-[var(--color-accent)] transition-colors">
              {WALLET}
            </span>
            <svg className="shrink-0 text-[var(--color-muted)] group-hover:text-[var(--color-accent)] transition-colors" width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="5" y="5" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
              <path d="M3 11V3a1 1 0 0 1 1-1h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
    </footer>
  );
}
