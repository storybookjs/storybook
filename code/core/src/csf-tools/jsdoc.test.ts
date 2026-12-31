import { expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import ts from 'typescript';

import {
  type Docblock,
  extractComponentDescription,
  extractDeclarationJSDocInfo,
  extractJSDocInfo,
} from './jsdoc.ts';

it('should extract @summary tag', () => {
  const code = dedent`description\n@summary\n my summary`;
  const tags = extractJSDocInfo(code);
  expect(tags).toMatchInlineSnapshot(`
    {
      "description": "description",
      "tags": {
        "summary": [
          "my summary",
        ],
      },
    }
  `);
});

it('keeps the lines after a line that ends in */, which raw text such as an HTML comment can hold', () => {
  const { description, tags } = extractJSDocInfo(
    'Reset the styles with /* reset */\nbefore you add a tag.\n@summary reset first'
  );
  expect(description).toBe('Reset the styles with /* reset */\nbefore you add a tag.');
  expect(tags).toEqual({ summary: ['reset first'] });
});

it('should extract @param tag with type', () => {
  const code = dedent`
 @param {Object} employee - The employee who is responsible for the project.
 @param {string} employee.name - The name of the employee.
 @param {string} employee.department - The employee's department.`;
  const tags = extractJSDocInfo(code);
  expect(tags).toMatchInlineSnapshot(`
    {
      "description": "",
      "tags": {
        "param": [
          "{Object} employee - The employee who is responsible for the project.",
          "{string} employee.name - The name of the employee.",
          "{string} employee.department - The employee's department.",
        ],
      },
    }
  `);
});

it('preserves line breaks in @example values with language-tagged code fences', () => {
  const code = dedent`
    Renders a button.

    @example
    \`\`\`tsx
    <Button label="Click" />
    \`\`\``;
  const { tags } = extractJSDocInfo(code);

  expect(tags.example).toEqual(['```tsx\n<Button label="Click" />\n```']);
});

it('preserves line breaks in @example values with untagged code fences', () => {
  const code = dedent`
    Renders a button.

    @example
    \`\`\`
    <Button label="Click" />
    \`\`\``;
  const { tags } = extractJSDocInfo(code);

  expect(tags.example).toEqual(['```\n<Button label="Click" />\n```']);
});

it('preserves prose and a fenced block in the same @example value', () => {
  const { tags } = extractJSDocInfo('@example Usage:\n```tsx\n<Button />\n```');

  expect(tags.example).toEqual(['Usage:\n```tsx\n<Button />\n```']);
});

it('preserves a fence that starts on the @example tag line', () => {
  const { tags } = extractJSDocInfo('@example ```tsx\n<Button />\n```');

  expect(tags.example).toEqual(['```tsx\n<Button />\n```']);
});

it('collapses multi-line tag values without code fences onto a single line', () => {
  const code = dedent`
    Renders a button.

    @deprecated Use the new Button
    component instead.`;
  const { tags } = extractJSDocInfo(code);

  expect(tags.deprecated).toEqual(['Use the new Button component instead.']);
});

it('preserves blank lines and newlines in the description so Markdown survives', () => {
  const code = dedent`
    ## Example button component

    Comes in three sizes: \`small\`, \`medium\`, and \`large\`.

    Can be primary or secondary.

    _This description is written as a comment above the component_
    @summary short summary`;
  const { description, tags } = extractJSDocInfo(code);

  expect(description).toBe(
    [
      '## Example button component',
      '',
      'Comes in three sizes: `small`, `medium`, and `large`.',
      '',
      'Can be primary or secondary.',
      '',
      '_This description is written as a comment above the component_',
    ].join('\n')
  );
  expect(tags).toEqual({ summary: ['short summary'] });
});

it('uses docblock tags when docgen JSDoc tags are empty', () => {
  const metaJsDoc = dedent`
    Meta description.

    @summary Meta summary.
    @describe Meta describe.
  `;

  expect(extractComponentDescription(metaJsDoc, 'Component description.', {})).toEqual({
    description: 'Meta describe.',
    summary: 'Meta summary.',
    jsDocTags: {
      describe: ['Meta describe.'],
      summary: ['Meta summary.'],
    },
  });
});

it('lets non-empty docgen JSDoc tags win over matching docblock tags', () => {
  const metaJsDoc = dedent`
    Meta description.

    @summary Meta summary.
    @describe Meta describe.
    @deprecated Use NewButton.
  `;

  expect(
    extractComponentDescription(metaJsDoc, 'Component description.', {
      describe: ['Component describe.'],
      summary: ['Component summary.'],
    })
  ).toEqual({
    description: 'Component describe.',
    summary: 'Component summary.',
    jsDocTags: {
      deprecated: ['Use NewButton.'],
      describe: ['Component describe.'],
      summary: ['Component summary.'],
    },
  });
});

it('trims a single-word tag value, whose name and empty description would otherwise join with a space', () => {
  expect(
    extractJSDocInfo('A button.\n\n@summary Clickable\n@deprecated Use NewButton.').tags
  ).toEqual({
    summary: ['Clickable'],
    deprecated: ['Use NewButton.'],
  });
});

// What TypeScript's checker reports of each docblock, which is what an editor shows on hover.
const readWithTypeScript = (documented: Docblock[]) => {
  const fileName = 'docblocks.ts';
  const code = documented
    .map(({ text, column }, index) => `${' '.repeat(column)}${text}\nexport const c${index} = 1;\n`)
    .join('');
  const host = ts.createCompilerHost({});
  const readSourceFile = host.getSourceFile;
  host.getSourceFile = (name, ...rest) =>
    name === fileName
      ? ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true)
      : readSourceFile.call(host, name, ...rest);
  const program = ts.createProgram([fileName], { noLib: true }, host);
  const checker = program.getTypeChecker();
  const exports = checker.getExportsOfModule(
    checker.getSymbolAtLocation(program.getSourceFile(fileName)!)!
  );
  return documented.map((_, index) => {
    const symbol = exports.find((candidate) => candidate.getName() === `c${index}`)!;
    const tags: Record<string, string[]> = {};
    for (const tag of symbol.getJsDocTags(checker)) {
      (tags[tag.name] ??= []).push(ts.displayPartsToString(tag.text).trim());
    }
    return {
      description: ts.displayPartsToString(symbol.getDocumentationComment(checker)),
      tags,
    };
  });
};

const docblocks: Record<string, Docblock> = {
  'a tag that starts mid-sentence': {
    column: 0,
    text: dedent`
      /**
       * Wraps the @angular/cdk overlay, see the docs.
       *
       * @summary for menus
       *   and popovers
       * @deprecated
       * @example <Menu />
       * @example <Popover />
       */
    `,
  },
  'an at sign in a code span': { column: 0, text: '/** Wraps the `@angular/cdk` overlay. */' },
  'an at sign after a space in a code span': {
    column: 0,
    text: dedent`
      /**
       * Install it with \`npm i @angular/cdk\`.
       *
       * @example Run \`npm i @angular/cdk\` first.
       */
    `,
  },
  'an email address': { column: 0, text: '/** Mail us at help@example.com. */' },
  'code in an example, which keeps its indentation': {
    column: 0,
    text: dedent`
      /**
       * A disclosure.
       *
       * @example
       *
       * \`\`\`html
       * <button
       *   type="button"
       *   [label]="'Settings'"
       * ></button>
       * \`\`\`
       */
    `,
  },
  'an example on the line after its tag, indented beyond it': {
    column: 0,
    text: dedent`
      /**
       * A filename.
       *
       * @example
       *   <Filename />
       *   <Other />
       */
    `,
  },
  'an example that starts on the line of its tag': {
    column: 2,
    text: ['/**', '   * @example <Menu>', '   *   <Item />', '   * </Menu>', '   */'].join('\n'),
  },
  'a description that starts on the first line': {
    column: 0,
    text: dedent`
      /** Renders one login prompt. The parent's
       *  Continue button answers the prompt.
       */
    `,
  },
  'an indented docblock': {
    column: 4,
    text: ['/** Renders one login prompt.', '     *  It owns the form.', '     */'].join('\n'),
  },
  'a description with an indented block': {
    column: 0,
    text: dedent`
      /**
       * Use it like this:
       *
       *     <Button />
       *
       * - one
       *   - nested
       */
    `,
  },
  'lines without an asterisk': {
    column: 0,
    text: ['/**', ' A button.', '   It is indented.', ' @summary short', '*/'].join('\n'),
  },
  'a decorator in an example, which starts a tag': {
    column: 0,
    text: dedent`
      /**
       * A button.
       *
       * @example
       * \`\`\`ts
       * @Component({ selector: 'app' })
       * class App {}
       * \`\`\`
       */
    `,
  },
  'a tag without text before the end': { column: 0, text: '/** A button. @deprecated */' },
  'two tags on one line': { column: 0, text: '/** @deprecated @internal */' },
  'text right after the opening': { column: 0, text: '/**A button.\n * It is primary.\n */' },
  'tabs for indentation': {
    column: 1,
    text: [
      '/**',
      '\t * A button.',
      '\t *',
      '\t * @example',
      '\t * <a>',
      '\t * \t<b />',
      '\t * </a>',
      '\t */',
    ].join('\n'),
  },
  'a link and a parameter without a type': {
    column: 0,
    text: dedent`
      /**
       * A button.
       *
       * @see https://example.com/button
       * @param props what it takes
       */
    `,
  },
  'a name that is no identifier': {
    column: 0,
    text: '/** Use the @2x image for a @my-size screen. */',
  },
};

it('reads each of these docblocks as TypeScript does', () => {
  const names = Object.keys(docblocks);
  const expected = readWithTypeScript(Object.values(docblocks));

  for (const [index, name] of names.entries()) {
    expect({ name, ...extractDeclarationJSDocInfo([docblocks[name]]) }).toEqual({
      name,
      ...expected[index],
    });
  }
});

it('reads a docblock in a file with CRLF line endings as TypeScript does', () => {
  const docblock = docblocks['code in an example, which keeps its indentation'];
  const [expected] = readWithTypeScript([
    { ...docblock, text: docblock.text.replaceAll('\n', '\r\n') },
  ]);

  expect(extractDeclarationJSDocInfo([docblock], '\r\n')).toEqual(expected);
  expect(expected.tags.example[0]).toContain('\r\n');
});

it('keeps the type of a tag as written, where TypeScript leaves it out', () => {
  const docblock = { column: 0, text: '/** @param {Props} props what it takes */' };

  expect(readWithTypeScript([docblock])[0].tags).toEqual({ param: ['props what it takes'] });
  expect(extractDeclarationJSDocInfo([docblock]).tags).toEqual({
    param: ['{Props} props what it takes'],
  });
});

it('reads these docblocks, so the comparison is not of nothing to nothing', () => {
  expect(
    Object.fromEntries(
      Object.entries(docblocks).map(([name, docblock]) => [
        name,
        extractDeclarationJSDocInfo([docblock]),
      ])
    )
  ).toMatchInlineSnapshot(`
    {
      "a decorator in an example, which starts a tag": {
        "description": "A button.",
        "tags": {
          "Component": [
            "({ selector: 'app' })
    class App {}
    \`\`\`",
          ],
          "example": [
            "\`\`\`ts",
          ],
        },
      },
      "a description that starts on the first line": {
        "description": "Renders one login prompt. The parent's
    Continue button answers the prompt.",
        "tags": {},
      },
      "a description with an indented block": {
        "description": "Use it like this:

        <Button />

    - one
      - nested",
        "tags": {},
      },
      "a link and a parameter without a type": {
        "description": "A button.",
        "tags": {
          "param": [
            "props what it takes",
          ],
          "see": [
            "https://example.com/button",
          ],
        },
      },
      "a name that is no identifier": {
        "description": "Use the",
        "tags": {
          "": [
            "2x image for a",
          ],
          "my-size": [
            "screen.",
          ],
        },
      },
      "a tag that starts mid-sentence": {
        "description": "Wraps the",
        "tags": {
          "angular": [
            "/cdk overlay, see the docs.",
          ],
          "deprecated": [
            "",
          ],
          "example": [
            "<Menu />",
            "<Popover />",
          ],
          "summary": [
            "for menus
    and popovers",
          ],
        },
      },
      "a tag without text before the end": {
        "description": "A button.",
        "tags": {
          "deprecated": [
            "",
          ],
        },
      },
      "an at sign after a space in a code span": {
        "description": "Install it with \`npm i",
        "tags": {
          "angular": [
            "/cdk\`.",
          ],
          "example": [
            "Run \`npm i @angular/cdk\` first.",
          ],
        },
      },
      "an at sign in a code span": {
        "description": "Wraps the \`@angular/cdk\` overlay.",
        "tags": {},
      },
      "an email address": {
        "description": "Mail us at help@example.com.",
        "tags": {},
      },
      "an example on the line after its tag, indented beyond it": {
        "description": "A filename.",
        "tags": {
          "example": [
            "<Filename />
      <Other />",
          ],
        },
      },
      "an example that starts on the line of its tag": {
        "description": "",
        "tags": {
          "example": [
            "<Menu>
    <Item />
    </Menu>",
          ],
        },
      },
      "an indented docblock": {
        "description": "Renders one login prompt.
    It owns the form.",
        "tags": {},
      },
      "code in an example, which keeps its indentation": {
        "description": "A disclosure.",
        "tags": {
          "example": [
            "\`\`\`html
    <button
      type="button"
      [label]="'Settings'"
    ></button>
    \`\`\`",
          ],
        },
      },
      "lines without an asterisk": {
        "description": "A button.
      It is indented.",
        "tags": {
          "summary": [
            "short",
          ],
        },
      },
      "tabs for indentation": {
        "description": "A button.",
        "tags": {
          "example": [
            "<a>
    	<b />
    </a>",
          ],
        },
      },
      "text right after the opening": {
        "description": "A button.
    It is primary.",
        "tags": {},
      },
      "two tags on one line": {
        "description": "",
        "tags": {
          "deprecated": [
            "",
          ],
          "internal": [
            "",
          ],
        },
      },
    }
  `);
});

it('keeps an inline link as written, where TypeScript prints what it resolves to', () => {
  expect(
    extractDeclarationJSDocInfo([
      { column: 0, text: '/** Wraps the {@link Overlay} of the CDK. */' },
    ])
  ).toEqual({ description: 'Wraps the {@link Overlay} of the CDK.', tags: {} });
});

it('reads the docblocks of one name as TypeScript merges them: a description on a line each, once', () => {
  expect(
    extractDeclarationJSDocInfo(
      [
        '/**\n * With a label.\n * @summary labelled\n */',
        '/** @deprecated */',
        '/** With a count. */',
        '/** With a label. */',
      ].map((text) => ({ text, column: 0 }))
    )
  ).toEqual({
    description: 'With a label.\nWith a count.',
    tags: { summary: ['labelled'], deprecated: [''] },
  });
});
