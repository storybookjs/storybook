// @vitest-environment happy-dom
import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import { STORY_ARGS_UPDATED } from 'storybook/internal/core-events';
import { SourceType } from 'storybook/internal/docs-tools';
import type { PreparedStory } from 'storybook/internal/types';

import type { DocsContextProps } from './DocsContext';
import type { SourceProps } from './Source';
import { useSourceProps } from './Source';
import type { SourceContextProps } from './SourceContainer';
import { UNKNOWN_ARGS_HASH } from './SourceContainer';

type ReducedStoryContext = ReturnType<DocsContextProps['getStoryContext']>;

const createMockDocsContext = (
  story: PreparedStory,
  storyContext: ReducedStoryContext,
  channel: Channel = new Channel({ async: false })
): DocsContextProps =>
  ({
    channel,
    storyById: () => story,
    getStoryContext: () => storyContext,
  }) as unknown as DocsContextProps;

describe('useSourceProps — source transform handling (issue #35889)', () => {
  it('does not apply parameter transform twice when snippet arrives on later render for auto args story', () => {
    const storyContext: ReducedStoryContext = {
      id: 'story--primary',
      parameters: {
        __isArgsStory: true,
        docs: {
          source: {
            type: SourceType.AUTO,
            originalSource: '<Button />',
            transform: (code: string) => `T:${code}`,
          },
        },
      },
      args: {},
      initialArgs: {},
      unmappedArgs: {},
    } as unknown as ReducedStoryContext;
    const story: PreparedStory = {
      id: 'story--primary',
      parameters: storyContext.parameters,
    } as unknown as PreparedStory;
    const docsContext = createMockDocsContext(story, storyContext);

    const { result, rerender } = renderHook(
      ({ sourceContext, serviceSnippet, props }) =>
        useSourceProps(props, docsContext, sourceContext, serviceSnippet),
      {
        initialProps: {
          sourceContext: { sources: {} } as SourceContextProps,
          serviceSnippet: '',
          props: {} as SourceProps,
        },
      }
    );

    // Initial render before snippet arrives falls back to originalSource transformed
    expect(result.current.code).toBe('T:<Button />');

    // Snippet arrives after initial render (already transformed by emitTransformCode)
    rerender({
      sourceContext: {
        sources: {
          'story--primary': {
            [UNKNOWN_ARGS_HASH]: { code: 'T:<Button />' },
          },
        },
      },
      serviceSnippet: '',
      props: {},
    });

    // Should not apply transform a second time (would be T:T:<Button />)
    expect(result.current.code).toBe('T:<Button />');
  });

  it('does not apply parameter transform twice when snippet arrives on later render for dynamic story', () => {
    const storyContext: ReducedStoryContext = {
      id: 'story--primary',
      parameters: {
        __isArgsStory: true,
        docs: {
          source: {
            type: SourceType.DYNAMIC,
            originalSource: '<Button />',
            transform: (code: string) => `T:${code}`,
          },
        },
      },
      args: {},
      initialArgs: {},
      unmappedArgs: {},
    } as unknown as ReducedStoryContext;
    const story: PreparedStory = {
      id: 'story--primary',
      parameters: storyContext.parameters,
    } as unknown as PreparedStory;
    const docsContext = createMockDocsContext(story, storyContext);

    const { result, rerender } = renderHook(
      ({ sourceContext, serviceSnippet, props }) =>
        useSourceProps(props, docsContext, sourceContext, serviceSnippet),
      {
        initialProps: {
          sourceContext: { sources: {} } as SourceContextProps,
          serviceSnippet: '',
          props: {} as SourceProps,
        },
      }
    );

    expect(result.current.code).toBe('');

    // Snippet arrives after initial render
    rerender({
      sourceContext: {
        sources: {
          'story--primary': {
            [UNKNOWN_ARGS_HASH]: { code: 'T:<Button />' },
          },
        },
      },
      serviceSnippet: '',
      props: {},
    });

    expect(result.current.code).toBe('T:<Button />');
  });

  it('applies transform when raw service snippet arrives even if emitted snippet is present', () => {
    const storyContext: ReducedStoryContext = {
      id: 'story--primary',
      parameters: {
        __isArgsStory: true,
        docs: {
          source: {
            type: SourceType.AUTO,
            originalSource: '<Button />',
            transform: (code: string) => `T:${code}`,
          },
        },
      },
      args: {},
      initialArgs: {},
      unmappedArgs: {},
    } as unknown as ReducedStoryContext;
    const story: PreparedStory = {
      id: 'story--primary',
      parameters: storyContext.parameters,
    } as unknown as PreparedStory;
    const docsContext = createMockDocsContext(story, storyContext);

    const { result, rerender } = renderHook(
      ({ sourceContext, serviceSnippet, props }) =>
        useSourceProps(props, docsContext, sourceContext, serviceSnippet),
      {
        initialProps: {
          sourceContext: {
            sources: {
              'story--primary': {
                [UNKNOWN_ARGS_HASH]: { code: 'T:<Button />' },
              },
            },
          } as SourceContextProps,
          serviceSnippet: '',
          props: {} as SourceProps,
        },
      }
    );

    expect(result.current.code).toBe('T:<Button />');

    // Raw service snippet arrives: not pre-transformed, so transform must be applied
    rerender({
      sourceContext: {
        sources: {
          'story--primary': {
            [UNKNOWN_ARGS_HASH]: { code: 'T:<Button />' },
          },
        },
      },
      serviceSnippet: '<Svc />',
      props: {},
    });

    expect(result.current.code).toBe('T:<Svc />');
  });

  it('transforms originalSource once for type code even when snippet is present', () => {
    const storyContext: ReducedStoryContext = {
      id: 'story--primary',
      parameters: {
        __isArgsStory: true,
        docs: {
          source: {
            type: SourceType.CODE,
            originalSource: '<Button />',
            transform: (code: string) => `T:${code}`,
          },
        },
      },
      args: {},
      initialArgs: {},
      unmappedArgs: {},
    } as unknown as ReducedStoryContext;
    const story: PreparedStory = {
      id: 'story--primary',
      parameters: storyContext.parameters,
    } as unknown as PreparedStory;
    const docsContext = createMockDocsContext(story, storyContext);

    const { result } = renderHook(
      ({ sourceContext, serviceSnippet, props }) =>
        useSourceProps(props, docsContext, sourceContext, serviceSnippet),
      {
        initialProps: {
          sourceContext: {
            sources: {
              'story--primary': {
                [UNKNOWN_ARGS_HASH]: { code: 'T:<Snippet />' },
              },
            },
          } as SourceContextProps,
          serviceSnippet: '',
          props: {} as SourceProps,
        },
      }
    );

    expect(result.current.code).toBe('T:<Button />');
  });

  it('transforms originalSource once for auto non-args story even when snippet is present', () => {
    const storyContext: ReducedStoryContext = {
      id: 'story--primary',
      parameters: {
        __isArgsStory: false,
        docs: {
          source: {
            type: SourceType.AUTO,
            originalSource: '<Button />',
            transform: (code: string) => `T:${code}`,
          },
        },
      },
      args: {},
      initialArgs: {},
      unmappedArgs: {},
    } as unknown as ReducedStoryContext;
    const story: PreparedStory = {
      id: 'story--primary',
      parameters: storyContext.parameters,
    } as unknown as PreparedStory;
    const docsContext = createMockDocsContext(story, storyContext);

    const { result } = renderHook(
      ({ sourceContext, serviceSnippet, props }) =>
        useSourceProps(props, docsContext, sourceContext, serviceSnippet),
      {
        initialProps: {
          sourceContext: {
            sources: {
              'story--primary': {
                [UNKNOWN_ARGS_HASH]: { code: 'T:<Snippet />' },
              },
            },
          } as SourceContextProps,
          serviceSnippet: '',
          props: {} as SourceProps,
        },
      }
    );

    expect(result.current.code).toBe('T:<Button />');
  });

  it('applies transformFromProps to emitted snippet when explicitly provided on props', () => {
    const storyContext: ReducedStoryContext = {
      id: 'story--primary',
      parameters: {
        __isArgsStory: true,
        docs: {
          source: {
            type: SourceType.DYNAMIC,
            transform: (code: string) => `T:${code}`,
          },
        },
      },
      args: {},
      initialArgs: {},
      unmappedArgs: {},
    } as unknown as ReducedStoryContext;
    const story: PreparedStory = {
      id: 'story--primary',
      parameters: storyContext.parameters,
    } as unknown as PreparedStory;
    const docsContext = createMockDocsContext(story, storyContext);

    const { result } = renderHook(
      ({ sourceContext, serviceSnippet, props }) =>
        useSourceProps(props, docsContext, sourceContext, serviceSnippet),
      {
        initialProps: {
          sourceContext: {
            sources: {
              'story--primary': {
                [UNKNOWN_ARGS_HASH]: { code: 'T:<Button />' },
              },
            },
          } as SourceContextProps,
          serviceSnippet: '',
          props: {
            transform: (code: string) => `/*prop*/ ${code}`,
          } as SourceProps,
        },
      }
    );

    expect(result.current.code).toBe('/*prop*/ T:<Button />');
  });

  it('reruns the source transform when the story args update', () => {
    const storyContext: ReducedStoryContext = {
      id: 'story--primary',
      parameters: {
        docs: {
          source: {
            type: SourceType.CODE,
            originalSource: '<Button />',
            transform: (_code: string, context: ReducedStoryContext) =>
              `<Button variant="${context.args.variant}" />`,
          },
        },
      },
      args: { variant: 'primary' },
      initialArgs: { variant: 'primary' },
      unmappedArgs: { variant: 'primary' },
    } as unknown as ReducedStoryContext;
    const story: PreparedStory = {
      id: 'story--primary',
      parameters: storyContext.parameters,
    } as unknown as PreparedStory;
    const channel = new Channel({ async: false });
    const docsContext = createMockDocsContext(story, storyContext, channel);

    const { result } = renderHook(() =>
      useSourceProps({} as SourceProps, docsContext, { sources: {} })
    );

    expect(result.current.code).toBe('<Button variant="primary" />');

    act(() => {
      Object.assign(storyContext, {
        args: { variant: 'secondary' },
        unmappedArgs: { variant: 'secondary' },
      });
      channel.emit(STORY_ARGS_UPDATED, {
        storyId: story.id,
        args: { variant: 'secondary' },
      });
    });

    expect(result.current.code).toBe('<Button variant="secondary" />');
  });

  it('transforms original source with updated args when the latest snippet has no args match', () => {
    const storyContext: ReducedStoryContext = {
      id: 'story--primary',
      parameters: {
        __isArgsStory: true,
        docs: {
          source: {
            type: SourceType.AUTO,
            originalSource: '<Button />',
            transform: (_code: string, context: ReducedStoryContext) =>
              `<Button a={${context.args.a}} />`,
          },
        },
      },
      args: { a: 1 },
      initialArgs: { a: 1 },
      unmappedArgs: { a: 1 },
    } as unknown as ReducedStoryContext;
    const story: PreparedStory = {
      id: 'story--primary',
      parameters: storyContext.parameters,
    } as unknown as PreparedStory;
    const channel = new Channel({ async: false });
    const docsContext = createMockDocsContext(story, storyContext, channel);
    const { result } = renderHook(() =>
      useSourceProps({} as SourceProps, docsContext, {
        sources: {},
        latestSources: { [story.id]: { code: '<Button a={1} />' } },
      })
    );

    expect(result.current.code).toBe('<Button a={1} />');

    act(() => {
      Object.assign(storyContext, {
        args: { a: 2 },
        unmappedArgs: { a: 2 },
      });
      channel.emit(STORY_ARGS_UPDATED, { storyId: story.id, args: { a: 2 } });
    });

    expect(result.current.code).toBe('<Button a={2} />');
  });

  it('renders explicit source code without a docs context', () => {
    const { result } = renderHook(() =>
      useSourceProps(
        { code: '<Button />' } as SourceProps,
        null as unknown as DocsContextProps,
        { sources: {} }
      )
    );

    expect(result.current.code).toBe('<Button />');
  });
});
