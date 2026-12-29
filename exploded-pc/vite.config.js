import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const address = { host: 'localhost', port: Number(process.env.PC_PORT ?? 5240), strictPort: true };

const threeLicence = () => readFileSync(new URL('./node_modules/three/LICENSE', import.meta.url), 'utf8').trim();

// The build drops every notice and three's licence asks for it in each copy. Behind the charset, which a browser
// looks for only in the first 1024 bytes.
const notice = {
  name: 'three-licence',
  apply: 'build',
  transformIndexHtml: (page) => page.replace(/<meta charset="utf-8">/i, (meta) => `${meta}\n<!--\nThis page holds three.js, https://threejs.org\n\n${threeLicence()}\n-->`),
};

export default defineConfig({
  // Relative, because the build has to run from any subfolder inside a sandboxed frame.
  base: './',
  plugins: [notice],
  server: address,
  preview: address,
  // Raised because three/webgpu alone is over the default limit and cannot be made smaller here.
  build: { chunkSizeWarningLimit: 2500, target: 'esnext' },
  test: { include: ['tests/**/*.test.js'], maxWorkers: 4, testTimeout: 30000 },
});
