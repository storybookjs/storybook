// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import { STORY_CODE_UPDATED, type StoryCodeState } from 'storybook/internal/core-events';

import { framedPreview, useStoryCode } from './useStoryCode.ts';

const storyId = 'button--primary';

type Preview = NonNullable<typeof __STORYBOOK_PREVIEW__>;

// A preview whose answers come when the test says.
const slowPreview = () => {
  const answers: Array<(state: StoryCodeState) => void> = [];
  const preview = {
    storyCode: vi.fn(() => new Promise<StoryCodeState>((resolve) => answers.push(resolve))),
    updateStoryCode: vi.fn(async () => {}),
    resetStoryCode: vi.fn(async () => {}),
  } as unknown as Preview;
  return { preview, answers };
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('framedPreview', () => {
  const frame = (contentWindow: object) => {
    const iframe = document.createElement('iframe');
    iframe.id = 'storybook-preview-iframe';
    Object.defineProperty(iframe, 'contentWindow', { value: contentWindow });
    document.body.appendChild(iframe);
  };

  it('is the preview the manager frames on its own origin', () => {
    const preview = {};
    frame({ origin: globalThis.origin, __STORYBOOK_PREVIEW__: preview });

    expect(framedPreview()).toBe(preview);
  });

  it('is nothing once a link took that frame to another origin', () => {
    frame({ origin: 'https://elsewhere.example.com', __STORYBOOK_PREVIEW__: {} });

    expect(framedPreview()).toBeUndefined();
  });

  it('is nothing when reading the frame throws', () => {
    frame({
      get origin() {
        throw new DOMException('Blocked a frame from accessing a cross-origin frame.');
      },
    });

    expect(framedPreview()).toBeUndefined();
  });
});

describe('useStoryCode', () => {
  it('takes no answer to a read started before the last edit', async () => {
    const { preview, answers } = slowPreview();
    const channel = new Channel({});
    const { result } = renderHook(() => useStoryCode(storyId, () => preview, channel, true));
    await waitFor(() => expect(answers).toHaveLength(1));

    act(() => result.current.update('<Button>ab</Button>'));
    await act(async () => answers[0]({ storyId, code: '<Button>a</Button>' }));

    expect(result.current.said).toBeUndefined();

    act(() => channel.emit(STORY_CODE_UPDATED, { storyId }));
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[1]({ storyId, code: '<Button>ab</Button>' }));

    expect(result.current.said).toEqual({ storyId, code: '<Button>ab</Button>' });
  });

  it('edits nothing once there is no preview to tell', async () => {
    const { preview, answers } = slowPreview();
    let there: Preview | undefined = preview;
    const { result } = renderHook(() => useStoryCode(storyId, () => there, new Channel({}), true));
    await waitFor(() => expect(answers).toHaveLength(1));
    await act(async () => answers[0]({ storyId, code: '<Button />' }));
    expect(result.current.edited).toBe(true);

    there = undefined;
    act(() => result.current.update('<Button>b</Button>'));

    expect(result.current.said).toBeUndefined();
    expect(result.current.edited).toBe(false);
  });
});
