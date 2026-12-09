import type {
  ArgsHolePlace,
  HoleRef,
  SnippetTemplate,
} from 'storybook/internal/docs-tools/snippets';

// The places a story-docs snippet prints an arg in: as code in the story's render, the args read as
// a whole as an object, or as the text it is in the html of a render that returns a template
// literal, the html the story draws.
export type HtmlHolePlace = { kind: 'code' } | ArgsHolePlace | { kind: 'text' };

export type HtmlHole = HoleRef<HtmlHolePlace>;

export type HtmlSnippetTemplate = SnippetTemplate<HtmlHolePlace>;

// The text a template literal makes of a value in a `${}`, where that is the value itself and not
// how an object or a function is written.
export const printText = (value: unknown): string | undefined =>
  value === null || ['string', 'number', 'boolean', 'undefined', 'bigint'].includes(typeof value)
    ? String(value)
    : undefined;
