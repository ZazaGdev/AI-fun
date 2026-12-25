import { defineConfig } from 'vitest/config';

const address = { host: 'localhost', port: Number(process.env.MINEFIELD_PORT ?? 5240), strictPort: true };

export default defineConfig({
  base: './',
  server: address,
  preview: address,
  // Raised because three/webgpu alone is over the default limit and cannot be made smaller here.
  build: { chunkSizeWarningLimit: 2500, target: 'esnext' },
  test: { include: ['tests/**/*.test.js'], maxWorkers: 4, testTimeout: 30000 },
});
