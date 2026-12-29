import { expectTypeOf, it } from 'vitest';

import type { AbstractRenderer } from './AbstractRenderer.ts';
import type { CanvasRenderer } from './CanvasRenderer.ts';
import type { DocsRenderer } from './DocsRenderer.ts';

it('accepts the same render options for canvas and docs', () => {
  expectTypeOf<CanvasRenderer['render']>().parameters.toEqualTypeOf<
    Parameters<AbstractRenderer['render']>
  >();
  expectTypeOf<DocsRenderer['render']>().parameters.toEqualTypeOf<
    Parameters<AbstractRenderer['render']>
  >();
});
