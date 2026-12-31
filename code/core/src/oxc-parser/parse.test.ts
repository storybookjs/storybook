import { beforeEach, describe, expect, it, vi } from 'vitest';

import { parse } from 'oxc-parser';

import { oxcParse } from './parse.ts';

vi.mock('oxc-parser', { spy: true });

// oxc's `program` is a lazy getter that deserializes the whole AST.
const programRead = vi.fn();

async function programReads(filePath: string, source: string) {
  const parsed = await oxcParse(filePath, source);
  return { reads: programRead.mock.calls.length, parsed };
}

describe('oxcParse', () => {
  beforeEach(async () => {
    const actual = await vi.importActual<typeof import('oxc-parser')>('oxc-parser');
    vi.mocked(parse).mockImplementation(async (...args) => {
      const result = await actual.parse(...args);
      const program = result.program;
      return Object.defineProperty({ ...result, module: result.module }, 'program', {
        get: () => {
          programRead();
          return program;
        },
      }) as typeof result;
    });
  });

  it('does not read the AST of a file without `require(`', async () => {
    const { reads, parsed } = await programReads('/src/a.ts', `import { b } from './b';`);

    expect(reads).toBe(0);
    expect(parsed.edges).toEqual([
      { specifier: './b', kind: 'static', importedNames: new Set(['b']) },
    ]);
  });

  it('does not read the AST of an ES-module-only file, even with `require(` in it', async () => {
    const { reads } = await programReads('/src/a.mjs', `// no require('./b') in ESM\nexport {};`);

    expect(reads).toBe(0);
  });

  it('marks an edge that comes from `export … from` alone as a re-export', async () => {
    const parsed = await oxcParse(
      '/src/index.ts',
      [
        `import './reset';`,
        `import { theme } from './theme';`,
        `export { theme };`,
        `export { Button } from './Button';`,
        `export * from './Card';`,
      ].join('\n')
    );

    expect(parsed.edges).toEqual([
      { specifier: './reset', kind: 'static', importedNames: null },
      { specifier: './theme', kind: 'static', importedNames: new Set(['theme']) },
      { specifier: './Button', kind: 'static', importedNames: null, reExport: true },
      { specifier: './Card', kind: 'static', importedNames: null, reExport: true },
    ]);
  });

  it('reads the AST of a file with `require(` to find its require calls', async () => {
    const { reads, parsed } = await programReads('/src/a.js', `const b = require('./b');`);

    expect(reads).toBeGreaterThan(0);
    expect(parsed.edges).toEqual([{ specifier: './b', kind: 'require', importedNames: null }]);
  });
});
