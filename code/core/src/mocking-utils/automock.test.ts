import { transformSync } from 'esbuild';
import { describe, expect, it, vi } from 'vitest';

import { getAutomockCode } from './automock.ts';
import { parseModule } from '../csf-tools/estree/ast.ts';

describe('getAutomockCode', () => {
  it('mocks destructured exports, including ones with defaults', () => {
    const code = `
      const obj = { a: 1, b: 2 };
      export const { a = 1, b: renamed } = obj;
      export const [first = 0] = [1];
      export async function getUser() {}
    `;

    const mocked = getAutomockCode(code, false, '/mod.ts').toString();

    for (const name of ['a', 'renamed', 'first', 'getUser']) {
      expect(mocked).toContain(`["${name}"]: ${name},`);
    }
  });

  it.each([
    ['export default (x);', 'const __vitest_default = (x);'],
    ['export /* a */ default /* b */ ((x));', 'const __vitest_default = ((x));'],
  ])('keeps the parentheses of %s', (code, declaration) => {
    const mocked = getAutomockCode(code, false, '/mod.ts').toString();

    expect(mocked.startsWith(declaration)).toBe(true);
    expect(() => parseModule(mocked, '/mod.ts')).not.toThrow();
  });

  it('mocks every export of a CRLF module', () => {
    const code = 'export const a = 1;\r\nexport function b() {}\r\nexport default a;\r\n';

    const mocked = getAutomockCode(code, false, '/mod.ts').toString();

    expect(mocked).toContain('["a"]: a,');
    expect(mocked).toContain('["b"]: b,');
    expect(mocked).toContain('["__vitest_default"]: __vitest_default,');
    expect(() => parseModule(mocked, '/mod.ts')).not.toThrow();
  });

  it('mocks a .ts module with generic arrows under a Vite id with a query', () => {
    const code = 'export const identity = <T>(value: T) => value;';

    const mocked = getAutomockCode(code, false, '/src/api.ts?v=abc').toString();

    expect(mocked).toContain('["identity"]: identity,');
  });
});

describe('getAutomockCode with TypeScript-only exports', () => {
  // Runs the mocked module, because a wrong export list only fails when the module is loaded.
  const loadMocked = async (code: string) => {
    vi.stubGlobal('__vitest_mocker__', { mockObject: (module: object) => module });
    const mocked = getAutomockCode(code, true, '/mod.ts').toString();
    const { code: js } = transformSync(mocked, { loader: 'ts', format: 'esm' });
    return { ...(await import(`data:text/javascript,${encodeURIComponent(js)}`)) };
  };

  it.each([
    ['an enum', `export enum Size { Small = 'small' }`, { Small: 'small' }],
    ['a const enum', `export const enum Size { Small = 'small' }`, { Small: 'small' }],
    [
      'a merged enum',
      `export enum Size { Small = 'small' }\nexport enum Size { Large = 'large' }`,
      { Small: 'small', Large: 'large' },
    ],
  ])('keeps %s', async (_, code, Size) => {
    expect(await loadMocked(`${code}\nexport const value = 1;`)).toEqual({ Size, value: 1 });
  });

  it('keeps an enum that is exported under two names', async () => {
    const code = `export { Size as Alias };\nexport enum Size { Small = 'small' }`;

    const Size = { Small: 'small' };
    expect(await loadMocked(code)).toEqual({ Size, Alias: Size });
  });

  it('keeps only the values of a mixed list', async () => {
    const code = 'type Props = {};\nconst value = 1;\nexport { value, type Props };';

    expect(await loadMocked(code)).toEqual({ value: 1 });
  });

  it('imports only the values of a mixed list from another file', () => {
    const code = `export { a, type B } from './x';`;

    const mocked = getAutomockCode(code, true, '/mod.ts').toString();

    expect(mocked).toContain(`import { a as __vitest_imported_0__ } from './x'`);
    expect(mocked).not.toMatch(/\bB\b/);
  });

  it.each([
    ['a type list', 'type Props = {};\nexport type { Props };'],
    ['an inline type', 'type Props = {};\nexport { type Props };'],
    ['a type from another file', `export type { Props } from './types';`],
    ['an inline type from another file', `export { type Props } from './types';`],
    ['all types of another file', `export type * from './types';`],
    ['an interface', 'export interface Props {}'],
    ['an ambient constant', 'export declare const version: string;'],
    ['an ambient enum', `export declare enum Size { Small = 'small' }`],
  ])('leaves out %s', async (_, code) => {
    expect(await loadMocked(`${code}\nexport const value = 1;`)).toEqual({ value: 1 });
  });
});
