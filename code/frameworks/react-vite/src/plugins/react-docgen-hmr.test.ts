import type { Rollup } from 'vite';
import { describe, expect, it, vi } from 'vitest';

import { reactDocgenHmr } from './react-docgen-hmr.ts';

const transform = (code: string) =>
  reactDocgenHmr.transform.handler.call({} as Rollup.TransformPluginContext, code);
const component = 'const Button = () => {}; Button.__docgenInfo = { description: "Before" };';
const refresh = 'import.meta.hot.accept((next) => {});';

async function update(next: Record<string, unknown> | undefined) {
  const { code } = transform(component + refresh)!;
  const hot = { accept: vi.fn(), invalidate: vi.fn() };
  const script = code.replaceAll('import.meta', 'meta').replace('import(', 'load(');
  new Function('meta', script + '\nfunction load() { return { Button }; }')({ hot });

  for (const [accept] of hot.accept.mock.calls) {
    await accept(next);
  }
  return hot.invalidate;
}

describe('React docgen hot updates', () => {
  it('propagates a changed component description to importing stories', async () => {
    const invalidate = await update({ Button: { __docgenInfo: { description: 'After' } } });
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('propagates removed documentation', async () => {
    expect(await update({ Button: {} })).toHaveBeenCalledOnce();
  });

  it('preserves Fast Refresh when only the implementation changes', async () => {
    const invalidate = await update({ Button: { __docgenInfo: { description: 'Before' } } });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('ignores failed updates', async () => {
    expect(await update(undefined)).not.toHaveBeenCalled();
  });

  it('leaves modules without docgen and modules that do not accept themselves alone', () => {
    expect(transform(refresh)).toBeUndefined();
    expect(transform(component)).toBeUndefined();
    expect(transform(component + "import.meta.hot.accept('./dep', () => {});")).toBeUndefined();
  });
});
