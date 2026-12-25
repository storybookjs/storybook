import { expectTypeOf, test } from 'vitest';

import type { Args } from 'storybook/internal/types';
import { useArgs } from 'storybook/manager-api';

type StoryArgs = { name: string; age: number };

test('useArgs carries its generic through args, updates, and resets', () => {
  // Without a generic, every tuple member falls back to the untyped `Args`.
  const [args, updateArgs, resetArgs, initialArgs] = useArgs();
  expectTypeOf(args).toEqualTypeOf<Args>();
  expectTypeOf(updateArgs).parameter(0).toEqualTypeOf<Partial<Args>>();
  expectTypeOf(resetArgs).parameter(0).toEqualTypeOf<string[] | undefined>();
  expectTypeOf(initialArgs).toEqualTypeOf<Args>();

  // Typed updates accept partial args, and resets only accept string keys.
  const [typedArgs, updateTypedArgs, resetTypedArgs, typedInitialArgs] = useArgs<StoryArgs>();
  expectTypeOf(typedArgs).toEqualTypeOf<StoryArgs>();
  expectTypeOf(typedInitialArgs).toEqualTypeOf<StoryArgs>();
  expectTypeOf(updateTypedArgs).parameter(0).toEqualTypeOf<Partial<StoryArgs>>();
  expectTypeOf(resetTypedArgs).parameter(0).toEqualTypeOf<(keyof StoryArgs)[] | undefined>();

  updateTypedArgs({ name: 'John' });
  resetTypedArgs(['name']);
  resetTypedArgs();

  // @ts-expect-error age must be a number, not a string
  updateTypedArgs({ age: 'thirty' });
  // @ts-expect-error size is not a key of StoryArgs
  resetTypedArgs(['size']);
});

test('resetArgs accepts only string keys, including with default Args', () => {
  const [, , resetArgs] = useArgs();
  resetArgs(['any']);
  // @ts-expect-error the public manager API only accepts string arg names
  resetArgs([1]);

  const marker = Symbol('marker');
  const [, , resetTypedArgs] = useArgs<{ name: string; 1: string; [marker]: string }>();
  resetTypedArgs(['name']);
  // @ts-expect-error numeric keys are not string arg names
  resetTypedArgs([1]);
  // @ts-expect-error symbol keys are not string arg names
  resetTypedArgs([marker]);
});
