import { afterEach, expect, test, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import { PRELOAD_ENTRIES, STORY_FINISHED } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';

// A factory that throws is the only way to fail on import; `spy: true` mocks still load the module.
const loadBlocks = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('the docs blocks must not load before the first story has finished');
  })
);
vi.mock('@storybook/addon-docs/blocks', loadBlocks);

// `addons.ready()` resolves once, with the first channel, so every test shares this one.
const channel = new Channel({ transport: { setHandler: () => {}, send: () => {} } });
addons.setChannel(channel);

const openPreview = async (search: string, entry: './index.ts' | './preview.ts' = './index.ts') => {
  vi.stubGlobal('location', { search });
  await (entry === './index.ts' ? import('./index.ts') : import('./preview.ts'));
  await vi.dynamicImportSettled();
};

const emit = async (event: string) => {
  channel.emit(event, {});
  await vi.dynamicImportSettled();
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  channel.removeAllListeners();
  loadBlocks.mockClear();
});

test('does not load the docs blocks when the preview opens on a story', async () => {
  await openPreview('?id=example-button--primary&viewMode=story');
  await emit(STORY_FINISHED);

  expect(loadBlocks).not.toHaveBeenCalled();
});

test('does not load the docs blocks for a preload before the first story has finished', async () => {
  await openPreview('?id=example-button--primary&viewMode=story');
  await emit(PRELOAD_ENTRIES);

  expect(loadBlocks).not.toHaveBeenCalled();
});

test('loads the docs blocks when the manager preloads entries after the first story', async () => {
  await openPreview('?id=example-button--primary&viewMode=story');
  await emit(STORY_FINISHED);
  await emit(PRELOAD_ENTRIES);

  expect(loadBlocks).toHaveBeenCalled();
});

test('does not load the docs blocks in the background for a project that only loads the preview entry', async () => {
  await openPreview('?id=example-button--primary&viewMode=story', './preview.ts');
  await emit(STORY_FINISHED);
  await emit(PRELOAD_ENTRIES);

  expect(loadBlocks).not.toHaveBeenCalled();
});

test.each(['./index.ts', './preview.ts'] as const)(
  'starts loading the docs blocks when the preview opens on a docs page (%s)',
  async (entry) => {
    await openPreview('?id=example-button--docs&viewMode=docs', entry);

    expect(loadBlocks).toHaveBeenCalled();
  }
);
