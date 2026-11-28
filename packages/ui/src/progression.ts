import { loadJSON, saveJSON } from '@webgames/engine';
import type { UI, UpgradeView } from './index';

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  max: number;
  cost: number;
  /** Cost added per level. Defaults to 60% of the base cost. */
  step?: number;
}

export interface RunResult {
  score: number;
  level?: number;
  won?: boolean;
}

export interface ProgressionOptions {
  gameId: string;
  upgrades: UpgradeDef[];
  /** Apply upgrade levels to the live game state. Called on boot and after every buy. */
  apply: (levels: Record<string, number>) => void;
  /** Convert a finished run into earned cores. */
  coresForRun: (result: RunResult) => number;
}

export interface Progression {
  readonly levels: Record<string, number>;
  readonly cores: number;
  open: () => void;
  buy: (id: string) => void;
  award: (result: RunResult) => number;
  refresh: () => void;
}

interface Profile {
  cores: number;
  upgrades: Record<string, number>;
  best: number;
  runs: number;
}

const emptyProfile = (): Profile => ({ cores: 0, upgrades: {}, best: 0, runs: 0 });

export function upgradeCost(def: UpgradeDef, level: number): number {
  return def.cost + level * (def.step ?? Math.max(1, Math.round(def.cost * 0.6)));
}

/**
 * Attaches a persistent upgrade tree to a game.
 * Also injects an "Upgrades" button into every HUD and a secondary
 * "Upgrades" action on every overlay, so games need no UI wiring.
 */
export function attachProgression(ui: UI, options: ProgressionOptions): Progression {
  const key = 'progression:' + options.gameId;
  let profile = loadJSON<Profile>(key, emptyProfile());
  if (!profile || typeof profile.cores !== 'number' || !profile.upgrades) profile = emptyProfile();

  const defs = options.upgrades;
  const levelOf = (id: string) => profile.upgrades[id] ?? 0;

  const open = () => {
    const views: UpgradeView[] = defs.map((def) => {
      const level = levelOf(def.id);
      const maxed = level >= def.max;
      const cost = upgradeCost(def, level);
      return {
        id: def.id,
        name: def.name,
        desc: def.desc,
        level,
        max: def.max,
        cost,
        maxed,
        affordable: !maxed && profile.cores >= cost,
      };
    });
    ui.showUpgrades({
      title: 'Upgrades',
      cores: profile.cores,
      upgrades: views,
      onBuy: buy,
      onClose: () => ui.hideUpgrades(),
    });
  };

  const buy = (id: string) => {
    const def = defs.find((d) => d.id === id);
    if (!def) return;
    const level = levelOf(id);
    if (level >= def.max) return;
    const cost = upgradeCost(def, level);
    if (profile.cores < cost) return;
    profile.cores -= cost;
    profile.upgrades[id] = level + 1;
    saveJSON(key, profile);
    options.apply(profile.upgrades);
    open();
  };

  const award = (result: RunResult) => {
    const cores = Math.max(0, Math.floor(options.coresForRun(result)));
    profile.cores += cores;
    profile.runs += 1;
    profile.best = Math.max(profile.best, result.score);
    saveJSON(key, profile);
    return cores;
  };

  const refresh = () => options.apply(profile.upgrades);

  // Inject the upgrade button into every HUD render.
  const originalSetHud = ui.setHud.bind(ui);
  ui.setHud = (state) => {
    const buttons = (state.buttons ?? []).filter((b) => b.id !== 'wg-upgrades');
    originalSetHud({
      ...state,
      buttons: [...buttons, { id: 'wg-upgrades', label: '⚙ Upgrades', onClick: open }],
    });
  };

  // Add a secondary upgrade action to every overlay (menu, win, game over).
  const originalSetOverlay = ui.setOverlay.bind(ui);
  ui.setOverlay = (state) => {
    if (!state) return originalSetOverlay(null);
    originalSetOverlay({
      ...state,
      secondaryLabel: state.secondaryLabel ?? '⚙ Upgrades',
      onSecondary: state.onSecondary ?? open,
    });
  };

  return {
    get levels() { return profile.upgrades; },
    get cores() { return profile.cores; },
    open,
    buy,
    award,
    refresh,
  };
}