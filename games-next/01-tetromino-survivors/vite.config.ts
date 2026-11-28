import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig(() => ({
  base: process.env.GAME_BASE || './',
  build: {
    outDir: process.env.OUT_DIR ? resolve(process.env.OUT_DIR) : 'dist',
    emptyOutDir: true,
    target: 'es2020',
  },
  server: { port: 5181 },
}));
