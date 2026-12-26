import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

it('leaves the check hooks out of the website build', async () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  expect(main, 'this test looks for the name the hooks go by: change it here and in scripts/ together').toContain('window.__minefield =');
  const made = await build({ root, mode: 'site', logLevel: 'silent', build: { write: false } });
  const page = [made].flat()[0].output.find((file) => file.fileName === 'index.html').source;
  expect(page.length).toBeGreaterThan(1e6);
  expect(page.includes('__minefield'), 'keep createHooks() in src/main.js behind import.meta.env.MODE !== \'site\'').toBe(false);
}, 120000);
