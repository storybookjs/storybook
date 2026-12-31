// Integration tests for the oxc-parser helpers in index.ts — exercises the real oxc-parser binary.
import { describe, expect, it } from 'vitest';

import {
  parseBarrelInfo,
  parseDefaultImports,
  parseLocalBindings,
  parseReExports,
} from './index.ts';

describe('parseReExports', () => {
  it('maps a named re-export to its source specifier and imported name', async () => {
    const map = await parseReExports('/tmp/barrel.ts', `export { Button } from './Button';`);

    expect(map.get('Button')).toEqual({ specifier: './Button', importedName: 'Button' });
  });

  it('maps `export { default as X }` — ExportImportNameKind has no Default variant', async () => {
    const map = await parseReExports('/tmp/barrel.ts', `export { default as Card } from './Card';`);

    expect(map.get('Card')).toEqual({ specifier: './Card', importedName: 'default' });
  });

  it('handles multiple named re-exports in one file', async () => {
    const source = [
      `export { Button } from './Button';`,
      `export { Input } from './Input';`,
      `export { default as Icon } from './Icon';`,
    ].join('\n');

    const map = await parseReExports('/tmp/barrel.ts', source);

    expect(map.get('Button')).toEqual({ specifier: './Button', importedName: 'Button' });
    expect(map.get('Input')).toEqual({ specifier: './Input', importedName: 'Input' });
    expect(map.get('Icon')).toEqual({ specifier: './Icon', importedName: 'default' });
  });

  it('skips wildcard `export * from "mod"` (no exportName)', async () => {
    const map = await parseReExports('/tmp/barrel.ts', `export * from './util';`);

    expect(map.size).toBe(0);
  });

  it('skips `export * as ns from "mod"` (importName.kind === All)', async () => {
    const map = await parseReExports('/tmp/barrel.ts', `export * as ns from './util';`);

    expect(map.size).toBe(0);
  });

  it('skips type-only re-exports', async () => {
    const map = await parseReExports(
      '/tmp/barrel.ts',
      `export type { ButtonProps } from './Button';`
    );

    expect(map.size).toBe(0);
  });

  it('returns empty map for a file with no re-exports', async () => {
    const map = await parseReExports('/tmp/a.ts', `export const x = 1;`);

    expect(map.size).toBe(0);
  });

  it('returns empty map on parse failure', async () => {
    const map = await parseReExports('/tmp/a.ts', '');

    expect(map).toBeInstanceOf(Map);
  });
});

describe('parseBarrelInfo', () => {
  it('maps an imported default that is exported by name to `default`', async () => {
    const { named } = await parseBarrelInfo(
      '/tmp/barrel.ts',
      `import Button from './Button'; export { Button };`
    );

    expect(named.get('Button')).toEqual({ specifier: './Button', importedName: 'default' });
  });

  it('maps an imported name that is exported in a second statement', async () => {
    const { named } = await parseBarrelInfo(
      '/tmp/barrel.ts',
      `import { Button } from './Button'; export { Button };`
    );

    expect(named.get('Button')).toEqual({ specifier: './Button', importedName: 'Button' });
  });

  it('skips an imported namespace that is exported by name', async () => {
    const info = await parseBarrelInfo(
      '/tmp/barrel.ts',
      `import * as NS from './ns'; export { NS };`
    );

    expect(info).toEqual({ named: new Map(), wildcards: [], declared: new Set() });
  });

  it('lists the names a module exports from its own scope', async () => {
    const { declared } = await parseBarrelInfo(
      '/tmp/Button.tsx',
      [
        `import { theme } from './theme';`,
        `const size = 1;`,
        `export const Button = () => null, { a, b: [c] } = theme;`,
        `export function useButton() {}`,
        `export class ButtonGroup {}`,
        `export enum Variant {}`,
        `export interface ButtonProps {}`,
        `export type Size = number;`,
        `export { size, size as buttonSize };`,
        `export { theme };`,
        `export { Icon } from './Icon';`,
        `export * from './Other';`,
        `export default Button;`,
      ].join('\n')
    );

    expect([...declared].sort()).toEqual(
      [
        'Button',
        'ButtonGroup',
        'ButtonProps',
        'Size',
        'Variant',
        'a',
        'buttonSize',
        'c',
        'default',
        'size',
        'useButton',
      ].sort()
    );
  });
});

describe('parseLocalBindings', () => {
  it('collects top-level variable, function and class declarations', async () => {
    const names = await parseLocalBindings(
      '/tmp/a.ts',
      `const a = 1, b = 2;\nlet c;\nfunction d() {}\nclass e {}`
    );

    expect([...names].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('collects names introduced via `export <declaration>`', async () => {
    const names = await parseLocalBindings(
      '/tmp/a.ts',
      `export const Tab = {};\nexport function Foo() {}\nexport class Bar {}`
    );

    expect([...names].sort()).toEqual(['Bar', 'Foo', 'Tab']);
  });

  it('excludes imports and re-exports whose binding lives in another module', async () => {
    const names = await parseLocalBindings(
      '/tmp/barrel.ts',
      `import { x } from './x';\nexport { Tab } from './Tabs';\nexport * from './Other';`
    );

    expect(names.size).toBe(0);
  });

  it('includes a local binding that is also separately re-exported by name', async () => {
    const names = await parseLocalBindings('/tmp/a.ts', `const Tab = {};\nexport { Tab };`);

    expect([...names]).toEqual(['Tab']);
  });

  it('skips destructuring patterns that are not referenceable by a single name', async () => {
    const names = await parseLocalBindings('/tmp/a.ts', `const { a } = obj;\nconst plain = 1;`);

    expect([...names]).toEqual(['plain']);
  });

  it('returns an empty set on parse failure', async () => {
    const names = await parseLocalBindings('/tmp/a.ts', `const = ;`);

    expect(names).toBeInstanceOf(Set);
    expect(names.size).toBe(0);
  });
});

describe('parseDefaultImports', () => {
  it('maps a default import to its module specifier', async () => {
    const map = await parseDefaultImports(
      'fixtures/Tab.vue',
      `import _sfc_main from './Tab.vue?vue&type=script&setup=true&lang.ts';`
    );

    expect(map.get('_sfc_main')).toBe('./Tab.vue?vue&type=script&setup=true&lang.ts');
  });

  it('maps a default import mixed with named specifiers', async () => {
    const map = await parseDefaultImports(
      'fixtures/a.ts',
      `import Button, { Icon } from './Button';`
    );

    expect(map.get('Button')).toBe('./Button');
    expect(map.has('Icon')).toBe(false);
  });

  it('excludes named, namespace and side-effect imports', async () => {
    const map = await parseDefaultImports(
      'fixtures/a.ts',
      `import { x } from './x';\nimport * as ns from './ns';\nimport './side-effect';`
    );

    expect(map.size).toBe(0);
  });

  it('excludes type-only default imports', async () => {
    const map = await parseDefaultImports('fixtures/a.ts', `import type Foo from './Foo';`);

    expect(map.size).toBe(0);
  });
});
