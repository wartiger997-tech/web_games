import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { GAMES, SLUGS } from '@/lib/games';

export function generateStaticParams() {
  return SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const game = GAMES.find((g) => g.slug === slug);
  return { title: game ? `${game.title} — Web Games Arcade` : 'Game — Web Games Arcade' };
}

export default async function GamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const game = GAMES.find((g) => g.slug === slug);
  if (!game) notFound();

  return (
    <main className="game-shell">
      <header className="game-bar">
        <Link href="/" className="back">
          ← Arcade
        </Link>
        <h1>{game.title}</h1>
        <span className="part">{game.part === 'mashup' ? 'Mashup' : 'Classic'}</span>
      </header>
      <iframe
        className="game-frame"
        src={`/games/${slug}/index.html`}
        title={game.title}
        allow="autoplay; fullscreen; gamepad"
      />
    </main>
  );
}