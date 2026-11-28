import type { Metadata } from 'next';
import '@webgames/ui/theme.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Web Games Arcade — 11 HTML5 games',
  description: 'Eleven lightweight HTML5 games: six two-mechanic mashups and five classic clones. TypeScript, canvas, mobile + desktop.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}