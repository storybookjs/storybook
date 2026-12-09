import { SourceType, getSourceSnippetRuntime } from 'storybook/internal/docs-tools';
import type { DecoratorFunction } from 'storybook/internal/types';

import './docs/register-print-hole.ts';
import { sourceDecorator } from './docs/sourceDecorator.ts';
import type { HtmlRenderer } from './types.ts';

// With the docgen server, the code of a story is its file's, from the story-docs service.
export const decorators: DecoratorFunction<HtmlRenderer>[] =
  getSourceSnippetRuntime() === 'preview' ? [sourceDecorator] : [];

export const parameters = {
  docs: {
    story: { inline: true },
    source: {
      type: SourceType.DYNAMIC,
      language: 'html',
      code: undefined,
      excludeDecorators: undefined,
    },
  },
};
