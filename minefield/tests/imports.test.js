import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SRC = new URL('../src/', import.meta.url);
// The owner asked for the files of the thrown earth to stay as they are.
const LEFT = new Set(['blast/earth.js']);
const IMPORT = /^import\s+([^'";]+?)\s+from\s+['"][^'"]+['"];?/gm;

function unused(source) {
  const rest = source.replace(IMPORT, '');
  return [...source.matchAll(IMPORT)]
    .flatMap(([, names]) => names.replace(/[{}]/g, ',').split(','))
    .map((name) => name.trim().split(/\s+as\s+/).at(-1))
    .filter((name) => name && !new RegExp(`(?<![\\w$])(?<![^.]\\.)${name.replace('$', '\\$')}(?![\\w$])`).test(rest));
}

describe('the imports of the game', () => {
  it('finds a name that is taken in and not used', () => {
    const source = "import Aye, { bee, cee as dee } from './x.js';\nimport * as eff from 'y';\nAye(); thing.bee(); dee([...eff]);\n";
    expect(unused(source)).toEqual(['bee']);
  });

  it('are all used', () => {
    const files = readdirSync(SRC, { recursive: true }).map((name) => name.replaceAll('\\', '/')).filter((name) => name.endsWith('.js'));
    expect(files.length).toBeGreaterThan(30);
    const found = files.filter((name) => !LEFT.has(name)).flatMap((name) => unused(readFileSync(new URL(name, SRC), 'utf8')).map((taken) => `${taken} in src/${name}`));
    expect(found, 'take these names out of their import lines').toEqual([]);
  });
});
