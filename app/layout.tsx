import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PrivatePDF — A considered document workspace',
  description:
    'A private PDF workspace for everyday life and business. Organize, convert, sign, fill forms, and create invoices locally in your browser.',
  keywords: ['PDF', 'offline', 'privacy', 'convert', 'merge', 'split', 'compress', 'redact'],
  authors: [{ name: 'JET' }],
  openGraph: {
    title: 'PrivatePDF — A considered document workspace',
    description: 'Process PDFs without ever leaving your device.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: '#173f35',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
