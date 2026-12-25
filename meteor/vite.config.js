import { defineConfig } from 'vitest/config';

const address = { host: 'localhost', port: Number(process.env.METEOR_PORT ?? 5210), strictPort: true };

export default defineConfig({
  // Relative, because the build has to run from any subfolder inside a sandboxed frame.
  base: './',
  server: address,
  preview: address,
  // Raised because three/webgpu alone is over the default limit and cannot be made smaller here.
  build: { chunkSizeWarningLimit: 2500, target: 'esnext' },
  test: { include: ['tests/**/*.test.js'], maxWorkers: 4, testTimeout: 30000 },
});
