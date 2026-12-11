import { expectTypeOf, test } from 'vitest';

import type { Args } from 'storybook/internal/types';
import { useArgs } from 'storybook/manager-api';

type StoryArgs = { name: string; age: number };

test('useArgs carries its generic through args, updates, and resets', () => {
  // Without a generic, every tuple member falls back to the untyped `Args`.
  const [args, updateArgs, resetArgs, initialArgs] = useArgs();
  expectTypeOf(args).toEqualTypeOf<Args>();
  expectTypeOf(updateArgs).parameter(0).toEqualTypeOf<Partial<Args>>();
  expectTypeOf(resetArgs).parameter(0).toEqualTypeOf<(keyof Args)[] | undefined>();
  expectTypeOf(initialArgs).toEqualTypeOf<Args>();

  // With a generic, args/initialArgs narrow to it, updates accept a Partial of
  // it, and resets only accept its own keys. Before the fix, `useArgs` took no
  // type parameters at all, so `useArgs<StoryArgs>()` below would not compile.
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
