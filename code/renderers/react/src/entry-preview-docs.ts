import { getSourceSnippetRuntime } from 'storybook/internal/docs-tools';
import type { DecoratorFunction } from 'storybook/internal/types';

import './docs/register-print-hole.ts';
import { applyDecorators } from './docs/applyDecorators.ts';
import { docsAnnotations } from './docs-annotations.ts';
import { jsxDecorator } from './docs/jsxDecorator.tsx';
import type { ReactRenderer } from './types.ts';

const snippetRuntime = getSourceSnippetRuntime();
const useCompileTimeSnippets =
  'FEATURES' in globalThis && globalThis?.FEATURES?.experimentalCodeExamples;

export const decorators: DecoratorFunction<ReactRenderer>[] =
  snippetRuntime === 'preview' && !useCompileTimeSnippets ? [jsxDecorator] : [];

export { applyDecorators };

export const parameters = {
  docs: {
    story: { inline: true },
  },
};

docsAnnotations.docs = { decorators, applyDecorators, parameters };
