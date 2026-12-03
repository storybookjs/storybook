import { describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import { listArgsDeclaration, referenceArgsDeclaration } from './args-declaration.ts';

const REFERENCE = '/// <reference path="./angular-args.generated.d.ts" />';

describe('referenceArgsDeclaration', () => {
  const preview = dedent`
    import type { Preview } from '@storybook/angular-vite';

    const preview: Preview = {};

    export default preview;
  `;

  it('puts the reference above the first import', () => {
    expect(referenceArgsDeclaration(preview)).toBe(`${REFERENCE}\n${preview}`);
  });

  it('changes nothing the second time', () => {
    const referenced = referenceArgsDeclaration(preview);

    expect(referenceArgsDeclaration(referenced)).toBe(referenced);
  });

  it.each([
    ['single quotes', `/// <reference path='./angular-args.generated.d.ts' />\n${preview}`],
    ['no leading ./', `/// <reference path="angular-args.generated.d.ts" />\n${preview}`],
    ['a comment above it', `// @ts-check\n/* eslint-disable */\n\n${REFERENCE}\n${preview}`],
    ['another reference above it', `/// <reference types="node" />\n${REFERENCE}\n${preview}`],
  ])('leaves a preview that has the reference with %s', (_, referenced) => {
    expect(referenceArgsDeclaration(referenced)).toBe(referenced);
  });

  it('adds the reference when the one there is below a statement, where it is a plain comment', () => {
    const belowImport = preview.replace('\n', `\n${REFERENCE}\n`);

    expect(referenceArgsDeclaration(belowImport)).toBe(`${REFERENCE}\n${belowImport}`);
  });

  it('adds the reference when the one there is for another file', () => {
    const other = `/// <reference path="./typings.d.ts" />\n${preview}`;

    expect(referenceArgsDeclaration(other)).toBe(`${REFERENCE}\n${other}`);
  });
});

describe('listArgsDeclaration', () => {
  it('adds the file to `files`, and keeps the comments', () => {
    const tsconfig = dedent`
      // The tsconfig of Storybook.
      {
        "extends": "../tsconfig.app.json",
        "compilerOptions": {
          "types": ["node"], // for main.ts
        },
        "include": ["../src/**/*.ts", "./preview.ts"],
        "files": ["./typings.d.ts"]
      }
    `;

    expect(listArgsDeclaration(tsconfig)).toMatchInlineSnapshot(`
      "// The tsconfig of Storybook.
      {
        "extends": "../tsconfig.app.json",
        "compilerOptions": {
          "types": ["node"], // for main.ts
        },
        "include": ["../src/**/*.ts", "./preview.ts"],
        "files": [
          "./typings.d.ts",
          "./angular-args.generated.d.ts"
        ]
      }"
    `);
  });

  it('creates `files` in a tsconfig that has none, with the indentation of the text', () => {
    expect(listArgsDeclaration('{\n\t"extends": "../tsconfig.json"\n}\n')).toBe(
      '{\n\t"extends": "../tsconfig.json",\n\t"files": [\n\t\t"./angular-args.generated.d.ts"\n\t]\n}\n'
    );
  });

  it('changes nothing the second time', () => {
    const listed = listArgsDeclaration('{ "files": [] }');

    expect(listArgsDeclaration(listed)).toBe(listed);
  });

  it('leaves a tsconfig that lists the file without the leading ./', () => {
    const tsconfig = '{ "files": ["angular-args.generated.d.ts"] }';

    expect(listArgsDeclaration(tsconfig)).toBe(tsconfig);
  });

  it.each([
    ['is not JSON', '{ "files": ['],
    ['is not an object', '["./typings.d.ts"]'],
    ['has `files` that are not an array', '{ "files": "./typings.d.ts" }'],
  ])('throws for a text that %s', (_, tsconfig) => {
    expect(() => listArgsDeclaration(tsconfig)).toThrow(SyntaxError);
  });
});
