import { afterEach, describe, expect, it, vi } from 'vitest';

import { parse } from 'oxc-parser';

import { oxcParse } from './parse.ts';

vi.mock('oxc-parser', { spy: true });

// oxc's `program` is a lazy getter that deserializes the whole AST.
async function programReads(filePath: string, source: string) {
  const actual = await vi.importActual<typeof import('oxc-parser')>('oxc-parser');
  const reads = vi.fn();
  vi.mocked(parse).mockImplementationOnce(async (...args) => {
    const result = await actual.parse(...args);
    const program = result.program;
    return Object.defineProperty({ ...result, module: result.module }, 'program', {
      get: () => {
        reads();
        return program;
      },
    }) as typeof result;
  });
  const parsed = await oxcParse(filePath, source);
  return { reads: reads.mock.calls.length, parsed };
}

describe('oxcParse', () => {
  afterEach(() => {
    vi.mocked(parse).mockReset();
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

  it('reads the AST of a file with `require(` to find its require calls', async () => {
    const { reads, parsed } = await programReads('/src/a.js', `const b = require('./b');`);

    expect(reads).toBeGreaterThan(0);
    expect(parsed.edges).toEqual([{ specifier: './b', kind: 'require', importedNames: null }]);
  });

  it('reads the imports and re-exports of a file over 2 MB, but not its AST', async () => {
    const { reads, parsed } = await programReads(
      '/src/big.js',
      `import './a';\nexport { b } from './b';\nrequire('./c');\n// ${'x'.repeat(2_000_000)}`
    );

    expect(reads).toBe(0);
    expect(parsed.edges.map((edge) => edge.specifier)).toEqual(['./a', './b']);
    expect(parsed.barrel?.named.get('b')).toEqual({ specifier: './b', importedName: 'b' });
  });
});

describe('the re-exports of oxcParse', () => {
  it('maps an imported default that is exported by name to `default`', async () => {
    const { barrel } = await oxcParse(
      '/tmp/barrel.ts',
      `import Button from './Button'; export { Button };`
    );

    expect(barrel?.named.get('Button')).toEqual({ specifier: './Button', importedName: 'default' });
  });

  it('maps an imported name that is exported in a second statement', async () => {
    const { barrel } = await oxcParse(
      '/tmp/barrel.ts',
      `import { Button } from './Button'; export { Button };`
    );

    expect(barrel?.named.get('Button')).toEqual({ specifier: './Button', importedName: 'Button' });
  });

  it('skips an imported namespace that is exported by name', async () => {
    const { barrel } = await oxcParse(
      '/tmp/barrel.ts',
      `import * as NS from './ns'; export { NS };`
    );

    expect(barrel).toEqual({ named: new Map(), wildcards: [] });
  });
});
