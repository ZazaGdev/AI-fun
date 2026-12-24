import { defineConfig } from 'vitest/config';

const address = { host: 'localhost', port: Number(process.env.TSUNAMI_PORT ?? 5200), strictPort: true };

export default defineConfig({
  server: address,
  preview: address,
  // Raised because three/webgpu alone is over the default limit and cannot be made smaller here.
  build: { chunkSizeWarningLimit: 2500, target: 'esnext', rollupOptions: { input: ['index.html', 'proof.html'] } },
  test: { include: ['tests/**/*.test.js'], maxWorkers: 4, testTimeout: 30000 },
});
