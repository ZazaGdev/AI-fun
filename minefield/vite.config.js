import { defineConfig } from 'vitest/config';

const address = { host: 'localhost', port: Number(process.env.MINEFIELD_PORT ?? 5240), strictPort: true };

// A page opened by a double click may not load a script file beside it, so everything goes into the one page.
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
  },
};

export default defineConfig({
  base: './',
  plugins: [onePage],
  server: address,
  preview: address,
  // Raised because the pictures are inside the script and three/webgpu alone is over the default limit.
  build: { chunkSizeWarningLimit: 30000, target: 'esnext', assetsInlineLimit: () => true, modulePreload: { polyfill: false } },
  test: { include: ['tests/**/*.test.js'], maxWorkers: 4, testTimeout: 30000 },
});
