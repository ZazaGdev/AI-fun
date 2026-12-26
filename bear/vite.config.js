import { defineConfig } from 'vitest/config';

const address = { host: 'localhost', port: Number(process.env.BEAR_PORT ?? 5250), strictPort: true };

export default defineConfig({
  // Relative, because the build has to run from any subfolder inside a sandboxed frame.
  base: './',
  server: address,
  preview: address,
  // Raised because three/webgpu alone is over the default limit and cannot be made smaller here.
  build: {
    chunkSizeWarningLimit: 2500,
    target: 'esnext',
    // Or the small sounds would be packed into the code and be loaded before the first picture.
    assetsInlineLimit: (path) => (path.endsWith('.mp3') ? false : undefined),
  },
  test: { include: ['tests/**/*.test.js'], maxWorkers: 4, testTimeout: 30000 },
});
