import { afterEach, expect, it, vi } from 'vitest';

import { finishAnimations } from './finish-animations.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

function animation(endTime = 600) {
  return {
    playState: 'running',
    playbackRate: 1,
    currentTime: 0,
    effect: { getComputedTiming: () => ({ endTime }) },
    finish: vi.fn(),
  };
}

it('finishes only running finite time-based animations', () => {
  const popup = animation();
  const skipped = [
    animation(Infinity),
    { ...animation(), playState: 'paused' },
    { ...animation(), playbackRate: 0 },
    { ...animation(), currentTime: { value: 50, unit: 'percent' } },
  ];
  vi.stubGlobal('document', {
    documentElement: {},
    querySelectorAll: () => [],
    getAnimations: () => [...skipped, popup],
  });

  finishAnimations();

  expect(popup.finish).toHaveBeenCalledOnce();
  for (const item of skipped) {
    expect(item.finish).not.toHaveBeenCalled();
  }
});

it('includes descendants when scoped to an element', () => {
  const child = animation();
  const getAnimations = vi.fn(() => [child]);
  finishAnimations({ getAnimations, querySelectorAll: () => [] } as unknown as Element);

  expect(getAnimations).toHaveBeenCalledWith({ subtree: true });
  expect(child.finish).toHaveBeenCalledOnce();
});
