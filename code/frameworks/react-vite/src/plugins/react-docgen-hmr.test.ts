import type { Rollup } from 'vite';
import { describe, expect, it, vi } from 'vitest';

import { reactDocgenHmr } from './react-docgen-hmr.ts';

const transform = (code: string) =>
  reactDocgenHmr.transform.handler.call({} as Rollup.TransformPluginContext, code);
const component =
  'export const Button = () => {}; Button.__docgenInfo = { description: "Before" };';
const refresh = `
import.meta.hot.accept((next) => {
  RefreshRuntime.validateRefreshBoundaryAndEnqueueUpdate(id, current, next);
});
`;

async function update(next: Record<string, unknown> | undefined, source = component) {
  const { code } = (await transform(source + refresh))!;
  const setup = `
    export const hot = import.meta.hot = { callbacks: [], accept(callback) { this.callbacks.push(callback); } };
    const RefreshRuntime = { validateRefreshBoundaryAndEnqueueUpdate() {} };
    const id = import.meta.url, current = {};
  `;
  const { hot } = await import(
    /* @vite-ignore */ 'data:text/javascript,' + encodeURIComponent(setup + code)
  );
  hot.invalidate = vi.fn();
  for (const callback of hot.callbacks) {
    await callback(next);
  }
  return hot.invalidate;
}

describe('React docgen hot updates', () => {
  it('propagates a changed component description to importing stories', async () => {
    const invalidate = await update({ Button: { __docgenInfo: { description: 'After' } } });
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('propagates the first description of a component without metadata', async () => {
    const invalidate = await update(
      { Button: { __docgenInfo: { description: 'New' } } },
      'export const Button = () => {};'
    );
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

  it('supports components named after built-in objects', async () => {
    const source = component.replaceAll('Button', 'JSON') + 'export const Object = () => {};';
    expect(await update({ JSON: {}, Object: {} }, source)).toHaveBeenCalledOnce();
  });

  it('does not create a new Fast Refresh boundary', async () => {
    expect(await transform(component)).toBeUndefined();
    expect(
      await transform(component + "\nimport.meta.hot.accept('./dep', () => {});")
    ).toBeUndefined();
    expect(
      await transform(component.replace('Before', 'import.meta.hot.accept(() => {})'))
    ).toBeUndefined();
  });

  it('leaves Fast Refresh examples in template literals and comments alone', async () => {
    expect(await transform(`export const example = \`${refresh}\`;`)).toBeUndefined();
    expect(
      await transform(`/* ${refresh} */\nexport const url = import.meta.url;`)
    ).toBeUndefined();
  });
});
