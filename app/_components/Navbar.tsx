"use client";

import Link from "next/link";
import { useState } from "react";

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="fixed top-0 inset-x-0 z-50 border-b border-[var(--color-border)] bg-[var(--color-background)]/90 backdrop-blur-md">
      <div className="mx-auto max-w-5xl px-5 h-14 flex items-center justify-between">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <span className="flex items-center justify-center w-7 h-7 rounded bg-[var(--color-accent)] text-white">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <rect x="2" y="1" width="7" height="9" rx="1" stroke="currentColor" strokeWidth="1.5" />
              <path d="M5 11h5a1 1 0 0 0 1-1V4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </span>
          <span className="font-semibold text-[var(--color-foreground)] tracking-tight text-sm">
            OfflinePDF
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-6 text-sm text-[var(--color-muted)]">
          <a href="#features" className="hover:text-[var(--color-foreground)] transition-colors">Features</a>
          <a href="#tools" className="hover:text-[var(--color-foreground)] transition-colors">Tools</a>
          <a href="#privacy" className="hover:text-[var(--color-foreground)] transition-colors">Privacy</a>
        </nav>

        {/* CTA */}
        <div className="flex items-center gap-3">
          <a
            href="/app"
            className="hidden md:inline-flex items-center gap-1.5 rounded bg-[var(--color-accent)] hover:bg-[var(--color-accent-dark)] text-white text-sm font-medium px-4 py-1.5 transition-colors"
          >
            Launch App
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2.5 6h7M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
          {/* Mobile hamburger */}
          <button
            className="md:hidden p-1 text-[var(--color-muted)]"
            aria-label="Toggle menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              {menuOpen ? (
                <path d="M4 4l12 12M4 16L16 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              ) : (
                <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="md:hidden border-t border-[var(--color-border)] bg-[var(--color-background)] px-5 py-4 flex flex-col gap-3 text-sm text-[var(--color-muted)]">
          <a href="#features" onClick={() => setMenuOpen(false)} className="hover:text-[var(--color-foreground)]">Features</a>
          <a href="#tools" onClick={() => setMenuOpen(false)} className="hover:text-[var(--color-foreground)]">Tools</a>
          <a href="#privacy" onClick={() => setMenuOpen(false)} className="hover:text-[var(--color-foreground)]">Privacy</a>
          <a
            href="/app"
            className="inline-flex items-center gap-1.5 rounded bg-[var(--color-accent)] text-white font-medium px-4 py-2 w-fit"
          >
            Launch App
          </a>
        </div>
      )}
    </header>
  );
}
