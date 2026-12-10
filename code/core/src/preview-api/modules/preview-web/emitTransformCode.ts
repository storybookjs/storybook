import type { Args, StoryContext } from 'storybook/internal/csf';

import { SNIPPET_RENDERED } from '../../../docs-tools/index.ts';
import { addons } from '../addons/index.ts';

type ReducedStoryContext = Omit<
  StoryContext<any, Args>,
  'abortSignal' | 'canvasElement' | 'step' | 'context'
>;

type Transformer =
  | ((code: string, storyContext: ReducedStoryContext) => string | Promise<string>)
  | undefined;

export async function emitTransformCode(
  source: string | undefined,
  context: ReducedStoryContext,
  { previewOnly = false, format }: { previewOnly?: boolean; format?: false } = {}
) {
  const transform = context.parameters?.docs?.source?.transform as Transformer;
  const { id, unmappedArgs } = context;

  const transformed = transform && source ? transform?.(source, context) : source;
  const result = transformed ? await transformed : undefined;

  // Note: The snippet payload emitted via SNIPPET_RENDERED is already transformed. `previewOnly`
  // tells the manager, which cannot run `transform` and may not hold the same args, to show it.
  // `format: false` says the code reads as it is, so nothing takes the indent off its lines.
  addons.getChannel().emit(SNIPPET_RENDERED, {
    id,
    source: result,
    args: unmappedArgs,
    previewOnly: previewOnly || Boolean(transform),
    ...(format === false && { format }),
  });
}
