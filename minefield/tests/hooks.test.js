import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('no two hooks have the same name, because the later one silently takes the place of the other', () => {
  const source = readFileSync(new URL('../src/play/hooks.js', import.meta.url), 'utf8');
  const names = [...source.matchAll(/^ {4}(?:async )?(\w+)\s*[(:]/gm)].map(([, name]) => name);
  expect(names.length).toBeGreaterThan(20);
  expect(names.filter((name, i) => names.indexOf(name) !== i), 'rename one of these in src/play/hooks.js').toEqual([]);
});
