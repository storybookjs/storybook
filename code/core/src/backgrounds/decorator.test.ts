// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { StoryContext } from 'storybook/internal/types';

import { defaultDecorateStory } from 'storybook/preview-api';

const makeContext = (backgrounds: unknown): StoryContext =>
  ({
    id: 'example--primary',
    viewMode: 'story',
    globals: { backgrounds },
    parameters: {
      backgrounds: {
        options: {
          red: { name: 'Red', value: 'red' },
        },
      },
    },
  }) as unknown as StoryContext;

const importPreview = async () => {
  vi.resetModules();
  vi.stubGlobal('FEATURES', { backgrounds: true });
  await import('storybook/internal/csf');
  const decorator = await import('./decorator.ts');
  const { default: defineBackgroundsPreview } = await import('./preview.ts');
  return { ...decorator, annotations: defineBackgroundsPreview() };
};

const runBeforeEach = async (
  beforeEach: Awaited<ReturnType<typeof importPreview>>['annotations']['beforeEach'],
  context: StoryContext
) => {
  const callbacks = Array.isArray(beforeEach) ? beforeEach : [beforeEach];
  await Promise.all(callbacks.map((callback) => callback?.(context)));
};

describe('backgrounds decorator', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('registers a beforeEach hook that applies the configured background', async () => {
    const { annotations, applyBackgroundAndGrid } = await importPreview();

    expect(annotations.beforeEach).toEqual([applyBackgroundAndGrid]);

    await runBeforeEach(annotations.beforeEach, makeContext({ value: 'red' }));

    expect(document.getElementById('addon-backgrounds-color')?.innerHTML).toContain(
      'background: red !important;'
    );
  });

  it('keeps the background when a global decorator initially does not render the story', async () => {
    const { annotations, withBackgroundAndGrid } = await importPreview();
    const context = makeContext({ value: 'red' });

    await runBeforeEach(annotations.beforeEach, context);

    const blockingDecorator = () => null;
    const decorated = defaultDecorateStory(
      () => 'story',
      [withBackgroundAndGrid, blockingDecorator]
    );

    expect(decorated(context)).toBeNull();
    expect(document.getElementById('addon-backgrounds-color')?.innerHTML).toContain(
      'background: red !important;'
    );
  });

  it('applies the shorthand story background before rendering', async () => {
    const { applyBackgroundAndGrid } = await importPreview();

    applyBackgroundAndGrid(makeContext('red'));

    expect(document.getElementById('addon-backgrounds-color')?.innerHTML).toContain(
      'background: red !important;'
    );
  });

  it('clears the background when no background is configured', async () => {
    const { applyBackgroundAndGrid } = await importPreview();
    document.head.innerHTML = '<style id="addon-backgrounds-color">stale</style>';

    applyBackgroundAndGrid(makeContext(undefined));

    expect(document.getElementById('addon-backgrounds-color')).toBeNull();
  });
});
