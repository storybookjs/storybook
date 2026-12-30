import { describe, expect, it } from 'vitest';

import { extractArgTypesFromData } from './extract-arg-types.ts';
import { htmlToText } from './html-to-text.ts';

const logger = { warn: () => {}, debug: () => {} };

const componentWithInput = (input: Record<string, unknown>) =>
  ({
    name: 'StatusComponent',
    type: 'component',
    inputsClass: [{ name: 'status', type: 'string', optional: false, ...input }],
    outputsClass: [],
    propertiesClass: [],
    methodsClass: [],
  }) as never;

const extractInput = (input: Record<string, unknown>, { modern = false } = {}) =>
  extractArgTypesFromData(componentWithInput(input), {
    compodocJson: { miscellaneous: {} } as never,
    filterNonInputControls: false,
    logger,
    modern,
    unwrapHtml: htmlToText,
  });

// Real Compodoc output: the tag comment is HTML, the member keeps the raw Markdown.
const deprecatedTag = (html: string) => ({
  tagName: { escapedText: 'deprecated' },
  comment: `<p>${html}</p>\n`,
});

describe('@deprecated description in legacy output', () => {
  it('uses the raw deprecation message when the description is blank', () => {
    const argTypes = extractInput({
      rawdescription: '\n\n',
      description: '',
      deprecationMessage: 'Use `tone` instead.',
      jsdoctags: [deprecatedTag('Use <code>tone</code> instead.')],
    });
    expect(argTypes.status.description).toBe('Use `tone` instead.');
    expect(argTypes.status.table).not.toHaveProperty('jsDocTags');
  });

  it('keeps a regular description and ignores a bare @deprecated tag', () => {
    expect(
      extractInput({ rawdescription: 'Current state', jsdoctags: [deprecatedTag('Old')] }).status
        .description
    ).toBe('Current state');
    expect(extractInput({ jsdoctags: [deprecatedTag('Old')] }).status.description).toBeUndefined();
  });

  it('keeps an empty description for a tag-only member that is not deprecated', () => {
    expect(extractInput({ rawdescription: '', description: '' }).status.description).toBe('');
    expect(
      extractInput({
        rawdescription: '',
        description: '',
        deprecationMessage: '',
        jsdoctags: [deprecatedTag('Old')],
      }).status.description
    ).toBe('');
  });

  it('does not change the modern output', () => {
    const argTypes = extractInput(
      {
        rawdescription: '\n\n',
        description: '',
        deprecationMessage: 'Use `tone` instead.',
        jsdoctags: [deprecatedTag('Use <code>tone</code> instead.')],
      },
      { modern: true }
    );
    expect(argTypes.status.description).toBe('\n\n');
    expect(argTypes.status.table?.jsDocTags).toEqual({ deprecated: 'Use tone instead.' });
  });

  it('uses the same description on the synthesized model output row', () => {
    const argTypes = extractArgTypesFromData(
      {
        name: 'StatusComponent',
        type: 'component',
        inputsClass: [
          {
            name: 'status',
            type: 'string',
            optional: false,
            line: 5,
            rawdescription: '',
            deprecationMessage: 'Use `tone` instead.',
            jsdoctags: [deprecatedTag('Use <code>tone</code> instead.')],
          },
        ],
        outputsClass: [
          {
            name: 'status',
            type: 'string',
            optional: false,
            line: 5,
            rawdescription: '',
            deprecationMessage: 'Use `tone` instead.',
            jsdoctags: [deprecatedTag('Use <code>tone</code> instead.')],
          },
        ],
        propertiesClass: [],
        methodsClass: [],
      } as never,
      {
        compodocJson: { miscellaneous: {} } as never,
        filterNonInputControls: false,
        logger,
        unwrapHtml: htmlToText,
      }
    );
    expect(argTypes.status.description).toBe('Use `tone` instead.');
    expect(argTypes.statusChange.description).toBe('Use `tone` instead.');
  });
});
