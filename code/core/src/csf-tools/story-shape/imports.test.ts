import { describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import { SourceEditor } from '../estree/editor.ts';
import { loadCsf } from '../CsfFile.ts';
import {
  collectImportBindings,
  collectUnboundIdentifiers,
  importedName,
  isTypeSpecifier,
} from './imports.ts';

const programPath = (code: string) => {
  return loadCsf(code, { makeTitle: (title) => title ?? 'title' }).program;
};

const importSpecifiers = (code: string) => {
  const declaration = programPath(code).body.find((node) => node.type === 'ImportDeclaration');

  if (declaration?.type !== 'ImportDeclaration') {
    throw new Error('Expected import declaration');
  }

  return declaration.specifiers;
};

describe('collectImportBindings', () => {
  it('collects value import bindings and skips type-only imports', () => {
    const bindings = collectImportBindings(
      programPath(dedent`
        import ButtonDefault from './button';
        import { Button, Icon as IconAlias, type ButtonProps } from './button';
        import * as ButtonNamespace from './namespace';
        import type { Theme } from './theme';
        import './side-effect';
      `)
    );

    expect(Object.fromEntries(bindings)).toMatchInlineSnapshot(`
      {
        "Button": {
          "importId": "./button",
          "importName": "Button",
        },
        "ButtonDefault": {
          "importId": "./button",
          "importName": "default",
        },
        "ButtonNamespace": {
          "importId": "./namespace",
          "importName": "*",
        },
        "IconAlias": {
          "importId": "./button",
          "importName": "Icon",
        },
      }
    `);
  });

  it('ignores side-effect imports with no specifiers', () => {
    expect(
      Object.fromEntries(
        collectImportBindings(
          programPath(dedent`
            import './setup';
          `)
        )
      )
    ).toEqual({});
  });

  it('includes type-only imports with isTypeOnly when includeTypes is enabled', () => {
    const bindings = collectImportBindings(
      programPath(dedent`
        import { Button, type ButtonProps } from './button';
        import type { Theme } from './theme';
        import type DefaultType from './default-type';
        import type * as Types from './types';
      `),
      { includeTypes: true }
    );

    expect(Object.fromEntries(bindings)).toEqual({
      Button: { importId: './button', importName: 'Button' },
      ButtonProps: { importId: './button', importName: 'ButtonProps', isTypeOnly: true },
      Theme: { importId: './theme', importName: 'Theme', isTypeOnly: true },
      DefaultType: { importId: './default-type', importName: 'default', isTypeOnly: true },
      Types: { importId: './types', importName: '*', isTypeOnly: true },
    });
  });
});

describe('collectUnboundIdentifiers', () => {
  it('captures annotation type references while excluding local types and scoped type params', () => {
    const editor = new SourceEditor(
      dedent`
        type LocalAlias = { id: string };
        const Helper = <ButtonProps extends object>(p: ButtonProps) => p as ButtonProps;
        const Example = (props: ButtonProps, local: LocalAlias, extra: typeof defaultProps) => (
          <Button {...props} />
        );
      `,
      'snippet.tsx'
    );

    const { values, types, typeQueries } = collectUnboundIdentifiers(editor);
    expect(values.has('Button')).toBe(true);
    expect(values.has('LocalAlias')).toBe(false);
    expect(types.has('ButtonProps')).toBe(true);
    expect(types.has('LocalAlias')).toBe(false);
    expect(typeQueries.has('defaultProps')).toBe(true);
  });

  it('keeps unbound runtime value references even when a local type alias shares the same name', () => {
    const editor = new SourceEditor(
      dedent`
        type save = () => void;
        const Example = (cb: save) => <Button onClick={save} />;
      `,
      'snippet.tsx'
    );

    const { values, types, typeQueries } = collectUnboundIdentifiers(editor);
    expect(values.has('save')).toBe(true);
    expect(values.has('Button')).toBe(true);
    expect(types.has('save')).toBe(false);
    expect(typeQueries.has('save')).toBe(false);
  });
});

describe('isTypeSpecifier', () => {
  it('returns true only for inline type import specifiers', () => {
    const [typeSpecifier, valueSpecifier] = importSpecifiers(dedent`
      import { type ButtonProps, Button } from './button';
    `);

    expect(isTypeSpecifier(typeSpecifier)).toBe(true);
    expect(isTypeSpecifier(valueSpecifier)).toBe(false);
  });
});

describe('importedName', () => {
  it('returns identifier and string-literal imported names', () => {
    const [identifierSpecifier, stringSpecifier] = importSpecifiers(dedent`
      import { Button, 'a-b' as ab } from './button';
    `);

    if (
      identifierSpecifier.type !== 'ImportSpecifier' ||
      stringSpecifier.type !== 'ImportSpecifier'
    ) {
      throw new Error('Expected named import specifiers');
    }

    expect(importedName(identifierSpecifier.imported)).toBe('Button');
    expect(importedName(stringSpecifier.imported)).toBe('a-b');
  });
});
