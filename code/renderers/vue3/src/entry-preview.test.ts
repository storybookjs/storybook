// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.doUnmock('vue');
});

describe('renderFromCode', () => {
  it('is exported where Vue has its template compiler', async () => {
    const { renderFromCode } = await import('./entry-preview.ts');

    expect(renderFromCode).toBeTypeOf('function');
  });

  it('is not exported with a runtime-only build of Vue, so that the code of a story is read-only', async () => {
    vi.doMock('vue', async (importOriginal) => ({
      ...(await importOriginal<typeof import('vue')>()),
      isRuntimeOnly: () => true,
    }));

    const { renderFromCode } = await import('./entry-preview.ts');

    expect(renderFromCode).toBeUndefined();
  });
});
