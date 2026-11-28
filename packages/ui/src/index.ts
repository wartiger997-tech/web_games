import { h, render } from 'preact';
import htm from 'htm';
import './theme.css';

const html = htm.bind(h);

export interface Stat {
  label?: string;
  value: string | number;
  color?: string;
}

export interface HudBar {
  value: number;
  max: number;
  color?: string;
}

export interface HudButton {
  id: string;
  label: string;
  onClick: () => void;
  active?: boolean;
}

export interface HudState {
  title?: string;
  stats?: Stat[];
  bar?: HudBar;
  rightTitle?: string;
  rightStats?: Stat[];
  buttons?: HudButton[];
}

export interface OverlayState {
  title: string;
  text?: string;
  stats?: Stat[];
  buttonLabel?: string;
  onButton?: () => void;
  tone?: 'win' | 'lose';
}

export interface UI {
  setHud: (state: HudState) => void;
  setOverlay: (state: OverlayState | null) => void;
  toast: (message: string, ms?: number) => void;
  destroy: () => void;
}

function StatView({ stat }: { stat: Stat }) {
  return html`<span class="wg-stat">
    ${stat.label ? html`<span>${stat.label}</span>` : null}
    <b style=${stat.color ? { color: stat.color } : undefined}>${stat.value}</b>
  </span>`;
}

function Hud({ state }: { state: HudState }) {
  const pct = state.bar ? Math.max(0, Math.min(100, (state.bar.value / Math.max(1, state.bar.max)) * 100)) : 0;
  return html`<div class="wg-hud">
    <div class="wg-hud-left">
      ${state.title ? html`<div class="wg-title">${state.title}</div>` : null}
      ${state.bar ? html`<div class="wg-bar"><i style=${{ width: pct + '%', background: state.bar.color || 'var(--wg-accent)' }}></i></div>` : null}
      ${state.stats && state.stats.length ? html`<div class="wg-stats">
        ${state.stats.map((stat) => html`<${StatView} key=${String(stat.label || stat.value)} stat=${stat} />`)}
      </div>` : null}
    </div>
    <div class="wg-hud-right">
      ${state.rightTitle ? html`<div class="wg-title">${state.rightTitle}</div>` : null}
      ${state.rightStats && state.rightStats.length ? html`<div class="wg-stats">
        ${state.rightStats.map((stat) => html`<${StatView} key=${String(stat.label || stat.value)} stat=${stat} />`)}
      </div>` : null}
      ${state.buttons && state.buttons.length ? html`<div class="wg-buttons">
        ${state.buttons.map((button) => html`<button
          key=${button.id}
          class=${'wg-btn' + (button.active ? ' active' : '')}
          onClick=${button.onClick}
        >${button.label}</button>`)}
      </div>` : null}
    </div>
  </div>`;
}

function Overlay({ state }: { state: OverlayState }) {
  return html`<div class="wg-overlay">
    <div class=${'wg-panel' + (state.tone ? ' ' + state.tone : '')} role="dialog" aria-modal="true">
      <h1>${state.title}</h1>
      ${state.text ? html`<p>${state.text}</p>` : null}
      ${state.stats && state.stats.length ? html`<div class="wg-stats">
        ${state.stats.map((stat) => html`<${StatView} key=${String(stat.label || stat.value)} stat=${stat} />`)}
      </div>` : null}
      <button class="wg-btn primary big" onClick=${state.onButton}>${state.buttonLabel || 'Play'}</button>
    </div>
  </div>`;
}

function App({ hud, overlay, toast }: { hud: HudState; overlay: OverlayState | null; toast: { message: string; visible: boolean } }) {
  return html`<div class="wg-ui">
    <${Hud} state=${hud} />
    <div class=${'wg-toast' + (toast.visible ? ' on' : '')}>${toast.message}</div>
    ${overlay ? html`<${Overlay} state=${overlay} />` : null}
  </div>`;
}

export function createUI(root: HTMLElement): UI {
  let hud: HudState = {};
  let overlay: OverlayState | null = null;
  const toast = { message: '', visible: false };
  let toastTimer = 0;

  const paint = () => render(html`<${App} hud=${hud} overlay=${overlay} toast=${toast} />`, root);

  paint();

  return {
    setHud(state) {
      hud = state;
      paint();
    },
    setOverlay(state) {
      overlay = state;
      paint();
    },
    toast(message, ms = 1500) {
      toast.message = message;
      toast.visible = true;
      paint();
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        toast.visible = false;
        paint();
      }, ms);
    },
    destroy() {
      window.clearTimeout(toastTimer);
      render(null, root);
    },
  };
}