'use client';

import { useEffect, useRef } from 'react';
import { AudioKit, createInput, createLoop, createStage } from '@webgames/engine';
import { createUI } from '@webgames/ui';
import { LOADERS } from '@/lib/loaders';

export default function GamePlayer({ slug }: { slug: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const uiRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};

    const boot = async () => {
      const canvas = canvasRef.current;
      const uiRoot = uiRef.current;
      const loader = LOADERS[slug];
      if (!canvas || !uiRoot || !loader) return;

      const mod = await loader();
      if (disposed || !canvasRef.current || !uiRef.current) return;

      const stage = createStage(canvas);
      const input = createInput(canvas, stage);
      const audio = new AudioKit();
      const ui = createUI(uiRoot);
      const game = mod.createGame({ stage, input, audio, ui });
      const step = slug === '02-merge-breaker' ? 1 / 240 : 1 / 120;
      const loop = createLoop(
        (dt) => game.update(dt),
        () => game.draw(),
        { step },
      );

      const unlock = () => audio.unlock();
      window.addEventListener('pointerdown', unlock, { once: true });
      window.addEventListener('keydown', unlock, { once: true });
      loop.start();

      cleanup = () => {
        loop.destroy();
        input.destroy();
        ui.destroy();
        game.destroy?.();
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
    };

    boot().catch((error) => {
      console.error('Failed to boot game', slug, error);
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [slug]);

  return (
    <div className="game-root">
      <canvas ref={canvasRef} aria-label="game canvas" />
      <div ref={uiRef} className="ui-layer" />
    </div>
  );
}