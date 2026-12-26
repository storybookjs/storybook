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

const extractInput = (input: Record<string, unknown>) =>
  extractArgTypesFromData(componentWithInput(input), {
    compodocJson: { miscellaneous: {} } as never,
    filterNonInputControls: false,
    logger,
    unwrapHtml: htmlToText,
  });

const deprecatedTag = (comment?: string) => ({
  tagName: { escapedText: 'deprecated' },
  ...(comment === undefined ? {} : { comment }),
});

describe('@deprecated description in legacy output', () => {
  it('uses the @deprecated comment as the description when there is no other description', () => {
    const argTypes = extractInput({ jsdoctags: [deprecatedTag('Use `tone` instead.')] });
    expect(argTypes.status.description).toBe('Use `tone` instead.');
    expect(argTypes.status.table).not.toHaveProperty('jsDocTags');
  });

  it('keeps a regular description and ignores a bare @deprecated tag', () => {
    expect(
      extractInput({ rawdescription: 'Current state', jsdoctags: [deprecatedTag('Old')] }).status
        .description
    ).toBe('Current state');
    expect(extractInput({ jsdoctags: [deprecatedTag()] }).status.description).toBeUndefined();
  });
});
