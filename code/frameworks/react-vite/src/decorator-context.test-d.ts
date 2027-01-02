import { expectTypeOf, test } from 'vitest';

import { definePreviewAddon } from 'storybook/internal/csf';

import { definePreview, type Preview } from './index.ts';

test('CSF4 decorators infer addon parameters and globals', () => {
  const addon = definePreviewAddon<{
    parameters: { example?: { value: string } };
    globals: { theme: 'light' | 'dark' };
  }>({});

  const preview = definePreview({
    addons: [addon],
    initialGlobals: { theme: 'light' },
    decorators: [
      (Story, { parameters, globals }) => {
        expectTypeOf(parameters.example?.value).toEqualTypeOf<string | undefined>();
        expectTypeOf(globals.theme).toEqualTypeOf<'light' | 'dark'>();
        // @ts-expect-error The addon's parameter value is a string.
        parameters.example!.value satisfies number;
        return Story();
      },
    ],
  });

  const meta = preview.meta({
    decorators: [
      (Story, { parameters, globals }) => {
        expectTypeOf(parameters.example?.value).toEqualTypeOf<string | undefined>();
        expectTypeOf(globals.theme).toEqualTypeOf<'light' | 'dark'>();
        return Story();
      },
    ],
  });

  meta.story({
    parameters: {
      // @ts-expect-error The addon's parameter value is a string.
      example: { value: 1 },
    },
  });

  meta.story({
    decorators: [
      (Story, { parameters, globals }) => {
        expectTypeOf(parameters.example?.value).toEqualTypeOf<string | undefined>();
        expectTypeOf(globals.theme).toEqualTypeOf<'light' | 'dark'>();
        return Story();
      },
    ],
  });
});

test('CSF3 decorators retain open parameters and globals', () => {
  const preview: Preview = {
    decorators: [
      (Story, { parameters, globals }) => {
        expectTypeOf(parameters.layout).toBeAny();
        expectTypeOf(parameters.customParameter).toBeAny();
        expectTypeOf(globals.customGlobal).toBeAny();
        return Story();
      },
    ],
  };

  expectTypeOf(preview).toEqualTypeOf<Preview>();
});
