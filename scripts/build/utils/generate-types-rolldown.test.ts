import { describe, expect, it } from 'vitest';

import {
  convertCommonJsNamespaceDeclaration,
  dropRuntimeHelperBindings,
} from './generate-types-rolldown.ts';

describe('convertCommonJsNamespaceDeclaration', () => {
  it('exports the namespace by default and each of its types by name', () => {
    const code = [
      "import {type ARIARole} from 'aria-query'",
      '',
      'declare namespace matchers {',
      '  interface DomQueryFunction {',
      '    (container: HTMLElement): HTMLElement[]',
      '  }',
      '  type Role = ARIARole',
      '  interface TestingLibraryMatchers<E, R extends void = void> {',
      '    toBeInTheDocument(): R',
      '  }',
      '}',
      '',
      'declare const matchers: matchers.TestingLibraryMatchers<any, void>',
      'export = matchers',
      '',
    ].join('\n');

    expect(convertCommonJsNamespaceDeclaration('matchers.d.ts', code)).toMatchInlineSnapshot(`
      "import {type ARIARole} from 'aria-query'

      declare namespace matchers {
        interface DomQueryFunction {
          (container: HTMLElement): HTMLElement[]
        }
        type Role = ARIARole
        interface TestingLibraryMatchers<E, R extends void = void> {
          toBeInTheDocument(): R
        }
      }

      declare const matchers: matchers.TestingLibraryMatchers<any, void>

      export { matchers as default };
      export type DomQueryFunction = matchers.DomQueryFunction;
      export type Role = matchers.Role;
      export type TestingLibraryMatchers<E, R extends void = void> = matchers.TestingLibraryMatchers<E, R>;

      "
    `);
  });

  it('keeps declarations of any other shape', () => {
    expect(convertCommonJsNamespaceDeclaration('a.d.ts', 'export declare const a: 1;')).toBeNull();
    expect(
      convertCommonJsNamespaceDeclaration('b.d.ts', 'declare const b: 1;\nexport = b;')
    ).toBeNull();
  });
});

describe('dropRuntimeHelperBindings', () => {
  it("takes the runtime helpers out of a chunk's export list and its importers' import lists", () => {
    const chunk = [
      'declare function waitFor(): void;',
      'type Queries = {};',
      'export { Queries as T, __exportAll as Pt, waitFor as At };',
    ].join('\n');
    const importer = [
      'import { At as waitFor$1, Pt as __exportAll, T as Queries } from "../chunk-B3kk92J1.js";',
      'export { waitFor$1 as waitFor, type Queries };',
    ].join('\n');

    expect(dropRuntimeHelperBindings(chunk)).toBe(
      [
        'declare function waitFor(): void;',
        'type Queries = {};',
        'export { Queries as T, waitFor as At };',
      ].join('\n')
    );
    expect(dropRuntimeHelperBindings(importer)).toBe(
      [
        'import { At as waitFor$1, T as Queries } from "../chunk-B3kk92J1.js";',
        'export { waitFor$1 as waitFor, type Queries };',
      ].join('\n')
    );
  });

  it('drops a list of nothing but helpers, and leaves declarations without them as they are', () => {
    const code = 'import { __reExport } from "./chunk.js";\nexport { a as b };';

    expect(dropRuntimeHelperBindings(code)).toBe('\nexport { a as b };');
    expect(dropRuntimeHelperBindings('export { a as b };')).toBe('export { a as b };');
    expect(dropRuntimeHelperBindings('declare const a: 1;\nexport { __exportAll as t };')).toBe(
      'declare const a: 1;\nexport {};'
    );
  });
});
