import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "OfflinePDF — Privacy-First PDF Toolkit",
  description:
    "A fully offline PDF & document toolkit. Every file stays on your device. Zero uploads, zero tracking, SHA-256 verified.",
  keywords: ["PDF", "offline", "privacy", "convert", "merge", "split", "compress", "redact"],
  authors: [{ name: "JET" }],
  openGraph: {
    title: "OfflinePDF — Privacy-First PDF Toolkit",
    description: "Process PDFs without ever leaving your device.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0ea5e9",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="bg-background font-sans">
      <body className={`${inter.variable} ${jetbrainsMono.variable} font-sans antialiased`}>
        {children}
      </body>
    </html>
  );
}
