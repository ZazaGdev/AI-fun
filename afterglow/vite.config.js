import { defineConfig } from 'vitest/config';

const address = { host: 'localhost', port: Number(process.env.AFTERGLOW_PORT ?? 5220), strictPort: true };

export default defineConfig({
  // Relative, because the build has to run from any subfolder inside a sandboxed frame.
  base: './',
  server: address,
  preview: address,
  build: { target: 'esnext' },
  test: { include: ['tests/**/*.test.js'], maxWorkers: 4, testTimeout: 30000 },
});
