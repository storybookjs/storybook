// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import {
  STORY_CODE_UPDATED,
  STORY_RENDER_PHASE_CHANGED,
  type StoryCodeState,
} from 'storybook/internal/core-events';

import type { CodeDialect } from '../../../code-element/types.ts';
import { framedPreview, useStoryCode } from './useStoryCode.ts';

const tag = (name: string) => ({ name, at: 0, props: {} });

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

  // What a play opens may take the focus once its animation, which the render waits for, has run.
  it('says the story plays from its play until its render is done, and only for this story', async () => {
    const { preview } = slowPreview();
    const channel = new Channel({});
    const there = () => preview;
    const { result } = renderHook(() => useStoryCode(storyId, there, channel, true));
    const phase = (newPhase: string, id = storyId) =>
      act(() => channel.emit(STORY_RENDER_PHASE_CHANGED, { storyId: id, newPhase }));

    phase('rendering');
    expect(result.current.playing).toBe(false);
    phase('playing');
    expect(result.current.playing).toBe(true);
    phase('finished', 'another--story');
    phase('played');
    phase('completing');
    expect(result.current.playing).toBe(true);
    phase('finished');
    expect(result.current.playing).toBe(false);

    // An edit while it plays draws in a render of its own, done before the one that played.
    phase('playing');
    phase('loading');
    phase('rendering');
    phase('finished');
    expect(result.current.playing).toBe(true);
    phase('aborted');
    expect(result.current.playing).toBe(false);

    // A render drawn afresh replaces the one that plays, which says nothing more.
    phase('playing');
    act(() =>
      channel.emit(STORY_RENDER_PHASE_CHANGED, { storyId, newPhase: 'loading', remount: true })
    );
    phase('finished');
    expect(result.current.playing).toBe(false);
  });

  describe('components', () => {
    const argTypes = { label: { name: 'label' } };
    const setup = (components: Record<string, string> | undefined) => {
      const names = { id: 'button', components: components ?? {} };
      const service = {
        queries: {
          storyComponents: {
            get: vi.fn(() => (components ? names : undefined)),
            loaded: vi.fn(async () => names),
          },
          storyComponent: {
            loaded: vi.fn(async ({ key }: { key: string }) =>
              key === 'key-of-button' ? { argTypes } : undefined
            ),
          },
        },
      };
      const preview = {
        storyCode: vi.fn(async () => undefined),
        storyCodeNames: vi.fn(async () => ['Button', 'Menu', 'MenuItem', 'helper']),
      } as unknown as Preview;
      const { result } = renderHook(() =>
        useStoryCode(storyId, () => preview, new Channel({}), true, service as never)
      );
      return { service, preview, components: () => result.current.components! };
    };

    it('names the components the service knows that the preview hands out to typed code', async () => {
      const { preview, components } = setup({
        Button: 'key-of-button',
        'Menu.Item': 'key-of-item',
        Unused: 'key-of-unused',
      });

      expect(await components().names([])).toEqual(['Button', 'Menu.Item']);
      expect(preview.storyCodeNames).toHaveBeenCalledWith({ storyId });
    });

    it('names what the code renders that the preview hands out, which the service may not know', async () => {
      const { components } = setup({ Button: 'key-of-button' });

      // `Menu` is an icon of a package; `div` and `Missing` are handed out by no file.
      expect(await components().names(['Menu', 'div', 'Missing', 'my-element'])).toEqual([
        'Button',
        'Menu',
      ]);
    });

    it('names a rendered tag by the names it finds its component by, as Vue does', async () => {
      vi.stubGlobal(Symbol.for('storybook/code-element/dialect') as unknown as string, {
        grammar: 'html',
        attribute: (prop) => ({ prop }),
        printAttribute: (prop, value) => `${prop}="${value}"`,
        printChildren: String,
        // `<menu-item>` finds `MenuItem` too; a tag of one word is an element of HTML.
        names: (tag) =>
          tag.includes('-')
            ? [tag, tag.replace(/(?:^|-)(\w)/g, (_, letter: string) => letter.toUpperCase())]
            : [],
      } satisfies CodeDialect);
      const { components } = setup({});

      expect(await components().names(['menu-item', 'menu', 'div', 'my-element'])).toEqual([
        'menu-item',
      ]);
    });

    it('names every custom element the service knows, which no code needs to hand out', async () => {
      const { components } = setup({
        'sl-button': 'key-of-sl-button',
        // An Angular selector that is no tag.
        'button[mat-button]': 'key-of-mat-button',
        Unused: 'key-of-unused',
      });

      expect(await components().names([])).toEqual(['sl-button']);
    });

    it('names what a tag opens with, where the dialect calls components by something else', async () => {
      // The renderer registers its dialect on `globalThis`.
      vi.stubGlobal(Symbol.for('storybook/code-element/dialect') as unknown as string, {
        grammar: 'html',
        attribute: (prop) => ({ prop }),
        printAttribute: (prop, value) => `${prop}="${value}"`,
        printChildren: String,
        draws: (element, name) => name === `${element.name}[${Object.keys(element.props)[0]}]`,
        opens: (name) => /^\w+/.exec(name)?.[0],
      } satisfies CodeDialect);
      const { preview, components } = setup({
        'button[primary]': 'key-of-button',
        'button[ghost]': 'key-of-ghost',
        '[tooltip]': 'key-of-tooltip',
      });

      expect(await components().names([])).toEqual(['button']);
      expect(preview.storyCodeNames).not.toHaveBeenCalled();
      const primary = { name: 'button', at: 0, props: { primary: { value: true } } };
      expect(await components().props(primary)).toBe(argTypes);
    });

    it('asks nothing of the service or the preview until something is to be offered', () => {
      const { service, preview } = setup(undefined);

      expect(service.queries.storyComponents.loaded).not.toHaveBeenCalled();
      expect(preview.storyCodeNames).not.toHaveBeenCalled();
    });

    it('loads the names of the story file before the props of one of its components', async () => {
      const { service, components } = setup(undefined);
      service.queries.storyComponents.loaded.mockResolvedValue({
        id: 'button',
        components: { Button: 'key-of-button' },
      });

      expect(await components().props(tag('Button'))).toBe(argTypes);
      expect(service.queries.storyComponents.loaded).toHaveBeenCalledWith({ id: 'button' });
    });

    it('reads a component by the key its name has when it is asked', async () => {
      const { service, components } = setup({ Button: 'key-of-button' });
      expect(await components().props(tag('Button'))).toBe(argTypes);

      service.queries.storyComponents.get.mockReturnValue({
        id: 'button',
        components: { Button: 'key-after-a-prop-changed' },
      });

      expect(await components().props(tag('Button'))).toBeUndefined();
      expect(service.queries.storyComponent.loaded).toHaveBeenLastCalledWith({
        key: 'key-after-a-prop-changed',
      });
    });

    it('has no props for a name the service does not know, or when it cannot be asked', async () => {
      const { service, components } = setup({ Button: 'key-of-button' });
      expect(await components().props(tag('constructor'))).toBeUndefined();

      service.queries.storyComponent.loaded.mockRejectedValue(new Error('Not Found'));

      expect(await components().props(tag('Button'))).toBeUndefined();
      expect(service.queries.storyComponent.loaded).toHaveBeenCalledTimes(1);
    });
  });
});
