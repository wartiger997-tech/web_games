import type { GameModule } from './types';

/** Static registry so Next.js can code-split each game into its own client chunk. */
export const LOADERS: Record<string, () => Promise<GameModule>> = {
  '01-tetromino-survivors': () => import('../games/01-tetromino-survivors/game') as Promise<GameModule>,
  '02-merge-breaker': () => import('../games/02-merge-breaker/game') as Promise<GameModule>,
  '03-flappy-paddle': () => import('../games/03-flappy-paddle/game') as Promise<GameModule>,
  '04-dungeon-sweeper': () => import('../games/04-dungeon-sweeper/game') as Promise<GameModule>,
  '05-beat-snake': () => import('../games/05-beat-snake/game') as Promise<GameModule>,
  '06-match-defense': () => import('../games/06-match-defense/game') as Promise<GameModule>,
  '07-2048': () => import('../games/07-2048/game') as Promise<GameModule>,
  '08-stack-tower': () => import('../games/08-stack-tower/game') as Promise<GameModule>,
  '09-wordle': () => import('../games/09-wordle/game') as Promise<GameModule>,
  '10-pipe-loop': () => import('../games/10-pipe-loop/game') as Promise<GameModule>,
  '11-cell-arena': () => import('../games/11-cell-arena/game') as Promise<GameModule>,
};