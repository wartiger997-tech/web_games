import Link from 'next/link';
import { GAMES } from '@/lib/games';

export default function Home() {
  const mashups = GAMES.filter((g) => g.part === 'mashup');
  const classics = GAMES.filter((g) => g.part === 'classic');

  return (
    <main className="hub">
      <header className="hero">
        <div className="brand-row">
          <img className="brand-logo" src="/icon.svg" width={56} height={56} alt="Arcade Eleven logo" />
          <div>
            <p className="eyebrow">11 games · one arcade</p>
            <h1>Arcade <span>Eleven</span></h1>
          </div>
        </div>
        <p>
          Eleven complete HTML5 games — six two-mechanic mashups and five fast-to-ship classics.
          Built with TypeScript, a fixed-timestep engine, Preact HUDs and a Next.js shell.
        </p>
        <div className="badges">
          <span>TypeScript</span>
          <span>Fixed 120 Hz simulation</span>
          <span>Zero image/audio assets</span>
          <span>Mobile + desktop</span>
        </div>
      </header>

      <section>
        <h2>Part 1 · Mashups</h2>
        <div className="grid">
          {mashups.map((g) => (
            <Link key={g.slug} href={`/games/${g.slug}`} className="card">
              <div className="num">{g.slug.slice(0, 2)}</div>
              <h3>{g.title}</h3>
              <p>{g.description}</p>
              <div className="tags">
                {g.tags.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2>Part 2 · Fast Classics</h2>
        <div className="grid">
          {classics.map((g) => (
            <Link key={g.slug} href={`/games/${g.slug}`} className="card">
              <div className="num">{g.slug.slice(0, 2)}</div>
              <h3>{g.title}</h3>
              <p>{g.description}</p>
              <div className="tags">
                {g.tags.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <footer>
        Each game is an independent Vite + TypeScript build served as a static island.
        The legacy zero-build versions remain in <code>games/</code> as a rollback baseline.
      </footer>
    </main>
  );
}