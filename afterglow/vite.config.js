import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const address = { host: 'localhost', port: Number(process.env.AFTERGLOW_PORT ?? 5220), strictPort: true };

const threeLicence = () => readFileSync(new URL('./node_modules/three/LICENSE', import.meta.url), 'utf8').trim();

// A sandboxed frame has no origin of its own, and a browser refuses it a script file unless the server sends CORS headers. With everything in the page, any server does.
const onePage = {
  name: 'one-page',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = bundle['index.html'];
    for (const [name, file] of Object.entries(bundle)) {
      if (file === page) continue;
      const source = file.type === 'chunk' ? file.code : String(file.source);
      const tag = file.type === 'chunk'
        ? new RegExp(`<script[^>]*src="\\./${name}"[^>]*></script>`)
        : new RegExp(`<link[^>]*href="\\./${name}"[^>]*>`);
      if (!tag.test(page.source)) this.error(`${name} is built but index.html does not load it, so it cannot be put into the page. Import it from src/main.js without splitting.`);
      page.source = page.source.replace(tag, '');
      const inline = file.type === 'chunk'
        ? `<script type="module">${source.replace(/<\/script/g, '<\\/script')}</script>`
        : `<style>${source}</style>`;
      // A function, because `$` in the code must not be read as a pattern.
      page.source = page.source.replace('</body>', () => `${inline}\n</body>`);
      delete bundle[name];
    }
    const charset = /<meta charset="utf-8"\s*\/?>/i;
    if (!charset.test(page.source)) this.error('index.html has no <meta charset="utf-8">, behind which three\'s licence goes. Put it back into index.html.');
    // The build drops every notice and three's licence asks for it in each copy. Behind the charset, which a browser
    // looks for only in the first 1024 bytes.
    page.source = page.source.replace(charset, (meta) => `${meta}\n<!--\nThis page holds three.js, https://threejs.org\n\n${threeLicence()}\n-->`);
  },
};

export default defineConfig({
  // Relative, because the build has to run from any subfolder inside a sandboxed frame.
  base: './',
  plugins: [onePage],
  server: address,
  preview: address,
  // Another folder for a build of one's own, so that it does not replace the one a server is showing from dist.
  build: { target: 'esnext', modulePreload: { polyfill: false }, outDir: process.env.AFTERGLOW_DIST || 'dist' },
  test: { include: ['tests/**/*.test.js'], maxWorkers: 4, testTimeout: 120000 },
});
