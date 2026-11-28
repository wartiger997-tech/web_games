import type { Metadata, Viewport } from 'next';
import '@webgames/ui/theme.css';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://arcade-eleven.vercel.app'),
  title: {
    default: 'Arcade Eleven — 11 HTML5 Games',
    template: '%s · Arcade Eleven',
  },
  description:
    'Eleven complete HTML5 games in one arcade: six two-mechanic mashups and five classic clones. TypeScript, fixed-step physics, mobile + desktop.',
  applicationName: 'Arcade Eleven',
  keywords: ['arcade', 'html5 games', 'browser games', '2048', 'wordle', 'snake', 'match 3', 'roguelike'],
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
  openGraph: {
    title: 'Arcade Eleven — 11 HTML5 Games',
    description: 'Six mashups. Five classics. Eleven games. No install, instant play.',
    type: 'website',
    siteName: 'Arcade Eleven',
  },
  twitter: {
    card: 'summary',
    title: 'Arcade Eleven — 11 HTML5 Games',
    description: 'Six mashups. Five classics. Eleven games. No install, instant play.',
  },
};

export const viewport: Viewport = {
  themeColor: '#0b0f17',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}