import { expect, it, vi } from 'vitest';

// Every `storybook` command imports the logger, and creating an `Intl.Segmenter` loads ICU data
// (about 10 ms on Node 26), so the logger must not create one when it loads. This is its own file
// so the logger loads fresh here, whatever other tests import first.
it('creates no Intl.Segmenter when imported', async () => {
  const Segmenter = vi.spyOn(Intl, 'Segmenter');

  await import('./index.ts');

  expect(Segmenter).not.toHaveBeenCalled();
});
