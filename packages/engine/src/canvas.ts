export interface Stage {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  resize: () => void;
  toLocal: (clientX: number, clientY: number) => { x: number; y: number };
  destroy: () => void;
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D is not supported in this browser.');

  const stage: Stage = {
    canvas,
    ctx,
    width: 0,
    height: 0,
    dpr: 1,
    resize: () => {
      const parent = canvas.parentElement;
      const width = Math.max(1, parent?.clientWidth || window.innerWidth);
      const height = Math.max(1, parent?.clientHeight || window.innerHeight);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      stage.width = width;
      stage.height = height;
      stage.dpr = dpr;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    toLocal: (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left) * (stage.width / Math.max(1, rect.width)),
        y: (clientY - rect.top) * (stage.height / Math.max(1, rect.height)),
      };
    },
    destroy: () => window.removeEventListener('resize', stage.resize),
  };

  window.addEventListener('resize', stage.resize);
  stage.resize();
  return stage;
}