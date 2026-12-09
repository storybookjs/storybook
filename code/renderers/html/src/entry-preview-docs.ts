import { SourceType } from 'storybook/internal/docs-tools';
import { registerCodeDialect } from 'storybook/internal/docs-tools/snippets';
import type { DecoratorFunction } from 'storybook/internal/types';

import { codeDialect } from './docs/code-dialect.ts';
import { sourceDecorator } from './docs/sourceDecorator.ts';
import type { HtmlRenderer } from './types.ts';

registerCodeDialect(codeDialect);

export const decorators: DecoratorFunction<HtmlRenderer>[] = [sourceDecorator];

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
