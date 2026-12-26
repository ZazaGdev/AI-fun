import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const address = { host: 'localhost', port: Number(process.env.BEAR_PORT ?? 5250), strictPort: true };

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
  // Open to all, as the server of a sandboxed frame has to be: such a frame has no address of its own.
  preview: { ...address, cors: { origin: '*' } },
  // Raised because three/webgpu alone is over the default limit and cannot be made smaller here.
  build: {
    chunkSizeWarningLimit: 2500,
    target: 'esnext',
    // Or the small sounds would be packed into the code and be loaded before the first picture.
    assetsInlineLimit: (path) => (path.endsWith('.mp3') ? false : undefined),
  },
  test: { include: ['tests/**/*.test.js'], maxWorkers: 4, testTimeout: 30000 },
});
