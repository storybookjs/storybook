import { describe, expect, it } from 'vitest';

import type { Docgen, PropInfo } from '../svelte2tsx/extract-docgen.ts';
import { buildApiDescription } from './api-description.ts';

const prop = (overrides: Pick<PropInfo, 'name' | 'typeText'> & Partial<PropInfo>): PropInfo => ({
  optional: false,
  ...overrides,
});

const docgen = (overrides: Partial<Docgen>): Docgen => ({ props: [], ...overrides });

describe('buildApiDescription', () => {
  it('returns undefined for a component without props, events or slots', () => {
    expect(buildApiDescription('Button', docgen({ events: [], slots: [] }))).toBeUndefined();
  });

  it('keeps `undefined` in the type of a required prop and unwraps only whole-type parentheses', () => {
    const result = buildApiDescription(
      'Button',
      docgen({
        props: [
          prop({ name: 'value', typeText: 'string | undefined' }),
          prop({
            name: 'render',
            typeText: '(() => void) | (() => string) | undefined',
            optional: true,
          }),
        ],
      })
    );
    expect(result).toMatchInlineSnapshot(`
      "## Props

      \`\`\`
      export interface ButtonProps {
        value: string | undefined;
        render?: (() => void) | (() => string);
      }
      \`\`\`"
    `);
  });

  it('keeps multiline descriptions and examples in a multiline doc comment', () => {
    const result = buildApiDescription(
      'Button',
      docgen({
        props: [
          prop({
            name: 'label',
            typeText: 'string',
            description: 'Text on the button.\nKeep it short.',
            jsDocTags: [
              { name: 'example', text: '<Button label="Save" />\n<Button label="Undo" />' },
            ],
          }),
        ],
      })
    );
    expect(result).toMatchInlineSnapshot(`
      "## Props

      \`\`\`
      export interface ButtonProps {
        /**
         * Text on the button.
         * Keep it short.
         *
         * @example <Button label="Save" />
         * <Button label="Undo" />
         */
        label: string;
      }
      \`\`\`"
    `);
  });

  it("leaves out a JS component's `@type` tag and a default the extractor could not print", () => {
    const result = buildApiDescription(
      'Accordion',
      docgen({
        props: [
          prop({
            name: 'id',
            typeText: 'string | undefined',
            optional: true,
            description: 'Unique ID of the accordion.',
            defaultValue: { text: '...' },
            jsDocTags: [{ name: 'type', text: '{string}' }],
          }),
        ],
      })
    );
    expect(result).toMatchInlineSnapshot(`
      "## Props

      \`\`\`
      export interface AccordionProps {
        /** Unique ID of the accordion. */
        id?: string;
      }
      \`\`\`"
    `);
  });

  it('prints a multiline default on one line', () => {
    const result = buildApiDescription(
      'FileInput',
      docgen({
        props: [
          prop({
            name: 'accept',
            typeText: 'string[] | undefined',
            optional: true,
            defaultValue: { text: "[\n  'image/*',\n  'text/*'\n]" },
          }),
        ],
      })
    );
    expect(result).toContain("accept?: string[] = [ 'image/*', 'text/*' ];");
  });

  it('drops the line comments of a multiline default, which would swallow the rest of the line', () => {
    const result = buildApiDescription(
      'Sizes',
      docgen({
        props: [
          prop({
            name: 'sizes',
            typeText: 'string[] | undefined',
            optional: true,
            defaultValue: { text: "[\n  'sm', // small\n  'https://x',\n]" },
            jsDocTags: [{ name: 'bindable', text: '' }],
          }),
        ],
      })
    );
    expect(result).toContain("sizes?: string[] = [ 'sm', 'https://x', ]; // bind:sizes={...}");
  });

  it('keeps URLs and block comments inside defaults intact', () => {
    const result = buildApiDescription(
      'Link',
      docgen({
        props: [
          prop({
            name: 'href',
            typeText: 'string | undefined',
            optional: true,
            defaultValue: { text: '"https://storybook.js.org"' },
          }),
          prop({
            name: 'config',
            typeText: '{ url: string } | undefined',
            optional: true,
            defaultValue: {
              text: "{\n  /* // kept */\n  url: 'https://example.com', // trailing\n}",
            },
          }),
        ],
      })
    );
    expect(result).toContain('href?: string = "https://storybook.js.org";');
    expect(result).toContain(
      "config?: { url: string } = { /* // kept */ url: 'https://example.com', };"
    );
  });

  it('prints no `@default` when the extractor found a default it cannot print, as the props table does', () => {
    const result = buildApiDescription(
      'Field',
      docgen({
        props: [
          prop({
            name: 'id',
            typeText: 'string | undefined',
            optional: true,
            defaultValue: { text: '...' },
            jsDocTags: [{ name: 'default', text: 'an auto-generated id' }],
          }),
        ],
      })
    );
    expect(result).toContain('  id?: string;\n');
  });

  it('names only the library types when they declare all the props', () => {
    const result = buildApiDescription(
      'Button',
      docgen({
        hiddenProps: [
          {
            fileName: 'node_modules/svelte/elements.d.ts',
            types: ['DOMAttributes', 'HTMLAttributes', 'AriaAttributes', 'HTMLButtonAttributes'],
            count: 438,
          },
        ],
      })
    );
    expect(result).toMatchInlineSnapshot(`
      "## Props

      \`\`\`
      export interface ButtonProps extends
        DOMAttributes, HTMLAttributes, AriaAttributes, HTMLButtonAttributes // node_modules/svelte/elements.d.ts (438 props)
      {}
      \`\`\`"
    `);
  });

  it('names the library types that declare the hidden props, per file with its count', () => {
    const result = buildApiDescription(
      'Modal',
      docgen({
        typeParams: 'T extends string',
        props: [prop({ name: 'value', typeText: 'T' })],
        hiddenProps: [
          { fileName: 'node_modules/fancy-ui/index.d.ts', types: ['ModalProps'], count: 41 },
          { fileName: 'node_modules/base-ui/index.d.ts', types: ['Attributes'], count: 1 },
        ],
      })
    );
    expect(result).toMatchInlineSnapshot(`
      "## Props

      \`\`\`
      export interface ModalProps<T extends string> extends
        ModalProps, // node_modules/fancy-ui/index.d.ts (41 props)
        Attributes // node_modules/base-ui/index.d.ts (1 prop)
      {
        value: T;
      }
      \`\`\`"
    `);
  });

  it('types each slot with the props it passes to its content', () => {
    const result = buildApiDescription(
      'List',
      docgen({
        slots: [
          { name: 'default', typeText: '{ item: string; index: number; }' },
          { name: 'empty-state', description: 'Shown when the list is empty.', typeText: '{}' },
        ],
      })
    );
    expect(result).toMatchInlineSnapshot(`
      "## Slots

      Each slot is typed with the props it passes to its content.

      \`\`\`
      export interface ListSlots {
        default: { item: string; index: number; };
        /** Shown when the list is empty. */
        "empty-state": {};
      }
      \`\`\`"
    `);
  });

  it('names the types after a component name that is not an identifier', () => {
    const result = buildApiDescription(
      '3d-viewer',
      docgen({ props: [prop({ name: 'model', typeText: 'string' })] })
    );
    expect(result).toContain('export interface Component3dviewerProps {');
  });
});
