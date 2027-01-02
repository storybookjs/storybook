import { describe, expect, it } from 'vitest';

import type { PreparedStory } from 'storybook/internal/types';

import type { DocsContextProps } from './DocsContext.ts';
import { getStoryProps } from './Story.tsx';

const createStory = (storyParameters: Record<string, unknown> = {}) =>
  ({
    id: 'button--primary',
    parameters: {
      docs: {
        story: storyParameters,
      },
    },
  }) as unknown as PreparedStory;

const docsContext = {} as unknown as DocsContextProps;

describe('getStoryProps — iframe sizing', () => {
  it('automatically resizes an iframe when no height is configured', () => {
    const props = getStoryProps({}, createStory(), docsContext);

    expect(props.inline).toBe(false);
    if (props.inline === false) {
      expect(props.height).toBe('100px');
      expect(props.autoResize).toBe(true);
    }
  });

  it.each([
    ['story height', { height: '300px' }],
    ['iframe height', { iframeHeight: '300px' }],
  ])('preserves an explicit %s', (_name, storyParameters) => {
    const props = getStoryProps({}, createStory(storyParameters), docsContext);

    expect(props.inline).toBe(false);
    if (props.inline === false) {
      expect(props.height).toBe('300px');
      expect(props.autoResize).toBe(false);
    }
  });

  it('gives the Story block height precedence over story parameters', () => {
    const props = getStoryProps(
      { height: '400px' },
      createStory({ iframeHeight: '300px' }),
      docsContext
    );

    expect(props.inline).toBe(false);
    if (props.inline === false) {
      expect(props.height).toBe('400px');
      expect(props.autoResize).toBe(false);
    }
  });
});
