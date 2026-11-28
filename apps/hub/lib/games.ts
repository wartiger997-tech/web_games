export interface GameMeta {
  slug: string;
  title: string;
  part: 'mashup' | 'classic';
  description: string;
  tags: string[];
}

export const GAMES: GameMeta[] = [
  {
    slug: '01-tetromino-survivors',
    title: 'Tetromino Survivors',
    part: 'mashup',
    description: 'Vampire Survivors auto-combat where enemies drop tetromino weapons you pack into a grid backpack.',
    tags: ['auto-shooter', 'inventory', 'merge'],
  },
  {
    slug: '02-merge-breaker',
    title: 'Merge Breaker',
    part: 'mashup',
    description: 'Arkanoid paddle + Suika merging: numbered blocks bounce, merge and detonate in chain reactions.',
    tags: ['brick-breaker', 'suika', 'physics'],
  },
  {
    slug: '03-flappy-paddle',
    title: 'Flappy Paddle',
    part: 'mashup',
    description: 'Flappy Bird in a shaft with Pong paddles for walls. Bounce to build multipliers and unlock the gate.',
    tags: ['one-button', 'pong', 'pinball'],
  },
  {
    slug: '04-dungeon-sweeper',
    title: 'Dungeon Sweeper',
    part: 'mashup',
    description: 'Minesweeper fog-of-war dungeon crawler. Numbers are adjacent enemy power; spend loot to clear tiles.',
    tags: ['minesweeper', 'roguelike', 'grid'],
  },
  {
    slug: '05-beat-snake',
    title: 'Beat Snake',
    part: 'mashup',
    description: 'Snake that ticks to a synthesized beat. Dash on the downbeat to slice hazards.',
    tags: ['snake', 'rhythm', 'audio'],
  },
  {
    slug: '06-match-defense',
    title: 'Match Defense',
    part: 'mashup',
    description: 'Tower defense on a match-3 grid: swap tiles to fire towers and upgrade adjacent artillery.',
    tags: ['match-3', 'tower-defense'],
  },
  {
    slug: '07-2048',
    title: '2048',
    part: 'classic',
    description: 'Grid math, tweened tiles, local best score, keyboard and swipe.',
    tags: ['puzzle', 'numbers'],
  },
  {
    slug: '08-stack-tower',
    title: 'Stack Tower',
    part: 'classic',
    description: 'One-button timing: drop the sliding block, trim the overhang, climb forever.',
    tags: ['one-button', 'timing'],
  },
  {
    slug: '09-wordle',
    title: 'Wordle',
    part: 'classic',
    description: 'Five-letter deduction with daily + endless modes and local stats.',
    tags: ['word', 'daily'],
  },
  {
    slug: '10-pipe-loop',
    title: 'Pipe Loop',
    part: 'classic',
    description: 'Rotate tiles to complete a circuit. Procedural, always-solvable levels.',
    tags: ['logic', 'procedural'],
  },
  {
    slug: '11-cell-arena',
    title: 'Cell Arena',
    part: 'classic',
    description: 'Single-player .io arena with AI bots, mass, camera and leaderboard.',
    tags: ['.io', 'bots'],
  },
];

export const SLUGS = GAMES.map((g) => g.slug);