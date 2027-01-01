import { describe, expect, it } from 'vitest';

import type { Component, CompodocJson, Property } from './compodoc-types.ts';
import { extractArgTypesFromData } from './extract-arg-types.ts';
import { htmlToText } from './html-to-text.ts';

const logger = { warn: () => {}, debug: () => {} };

const compodocJson: CompodocJson = { miscellaneous: {} };

const componentWithMembers = ({
  inputsClass = [],
  outputsClass = [],
}: {
  inputsClass?: Property[];
  outputsClass?: Property[];
}): Component => ({
  name: 'StatusComponent',
  type: 'component',
  inputsClass,
  outputsClass,
  propertiesClass: [],
  methodsClass: [],
});

const componentWithInput = (input: Partial<Property>): Component =>
  componentWithMembers({
    inputsClass: [{ name: 'status', type: 'string', optional: false, ...input }],
  });

const extractInput = (input: Partial<Property>, { modern = false } = {}) =>
  extractArgTypesFromData(componentWithInput(input), {
    compodocJson,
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
      extractInput({
        rawdescription: 'Current state',
        deprecationMessage: 'Use `tone` instead.',
        jsdoctags: [deprecatedTag('Old')],
      }).status.description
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
    const modelMember: Property = {
      name: 'status',
      type: 'string',
      optional: false,
      line: 5,
      rawdescription: '',
      deprecationMessage: 'Use `tone` instead.',
      jsdoctags: [deprecatedTag('Use <code>tone</code> instead.')],
    };
    const argTypes = extractArgTypesFromData(
      componentWithMembers({ inputsClass: [modelMember], outputsClass: [modelMember] }),
      {
        compodocJson,
        filterNonInputControls: false,
        logger,
        unwrapHtml: htmlToText,
      }
    );
    expect(argTypes.status.description).toBe('Use `tone` instead.');
    expect(argTypes.statusChange.description).toBe('Use `tone` instead.');
  });
});
