// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
  storyContext: ReducedStoryContext
): DocsContextProps =>
  ({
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

  it('shows the emitted snippet of an auto story that takes no args, transformed once', () => {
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

    expect(result.current.code).toBe('T:<Snippet />');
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
});

describe('useSourceProps, where the server reads how a story is drawn', () => {
  beforeEach(() => vi.stubGlobal('FEATURES', { docgenServer: true }));

  const written = 'export const Primary = {};';
  const storyOf = (source: Record<string, unknown> = {}) => {
    const storyContext = {
      id: 'story--primary',
      parameters: { docs: { source: { originalSource: written, ...source } } },
      args: {},
      initialArgs: {},
      unmappedArgs: {},
    } as unknown as ReducedStoryContext;
    const story = { id: storyContext.id, parameters: storyContext.parameters } as PreparedStory;
    return createMockDocsContext(story, storyContext);
  };
  const emits = (code: string, warning?: string): SourceContextProps => ({
    sources: { 'story--primary': { [UNKNOWN_ARGS_HASH]: { code, warning } } },
  });
  const noEmit: SourceContextProps = { sources: {} };

  const serviceSays = (markup = '', warning?: string, loading = false) => ({
    markup,
    warning,
    loading,
  });

  it('waits for the service to answer, and for nothing the story does', () => {
    const docsContext = storyOf();
    const { result, rerender } = renderHook(
      ({ markup, warning, loading }) =>
        useSourceProps({}, docsContext, noEmit, markup, warning, loading),
      { initialProps: serviceSays('', undefined, true) }
    );
    expect(result.current).toMatchObject({ code: '', isLoading: true });

    rerender(serviceSays('<Button />'));
    expect(result.current).toMatchObject({ code: '<Button />', format: false });
    expect(result.current.isLoading).toBeUndefined();
  });

  it("shows the story's source as written, with the warning, once the service has no markup", () => {
    const { result } = renderHook(() =>
      useSourceProps({}, storyOf(), noEmit, '', 'No snippet.', false)
    );
    expect(result.current).toMatchObject({
      code: written,
      language: 'jsx',
      warning: 'No snippet. Showing the story source instead.',
    });
    expect(result.current.isLoading).toBeUndefined();
  });

  it('does not transform while the service is still to answer', () => {
    const transform = vi.fn((code: string) => `${code} // transformed`);
    const docsContext = storyOf({ transform });
    const { result, rerender } = renderHook(
      ({ markup, warning, loading }) =>
        useSourceProps({}, docsContext, noEmit, markup, warning, loading),
      { initialProps: serviceSays('', undefined, true) }
    );
    expect(result.current).toMatchObject({ code: '', isLoading: true });
    expect(transform).not.toHaveBeenCalled();

    rerender(serviceSays('<Button />'));
    expect(result.current.code).toBe('<Button /> // transformed');
  });

  it('keeps the warning of markup a transform rewrote', () => {
    const transform = (code: string) => `${code} // transformed`;
    const { result } = renderHook(() =>
      useSourceProps({}, storyOf({ transform }), noEmit, '<Button />', 'Incomplete.', false)
    );
    expect(result.current).toMatchObject({
      code: '<Button /> // transformed',
      warning: 'Incomplete.',
    });
  });

  it('shows what the renderer of the story emitted where the service has no markup', () => {
    const { result } = renderHook(() =>
      useSourceProps({}, storyOf(), emits('<button>Go</button>'), '', undefined, false)
    );
    expect(result.current.code).toBe('<button>Go</button>');
  });

  it('shows the source as written of a story that asks for its snippet, once the service has no markup', () => {
    const { result } = renderHook(() =>
      useSourceProps({}, storyOf({ type: SourceType.DYNAMIC }), noEmit, '', undefined, false)
    );
    expect(result.current.code).toBe(written);
    expect(result.current.isLoading).toBeUndefined();
  });

  it('shows what the renderer emitted for a story that asks for its snippet', () => {
    const { result } = renderHook(() =>
      useSourceProps(
        {},
        storyOf({ type: SourceType.DYNAMIC }),
        emits('<my-button></my-button>'),
        '',
        undefined,
        false
      )
    );
    expect(result.current.code).toBe('<my-button></my-button>');
  });

  it('does not wait for the code of a story whose source as written is asked for', () => {
    const { result } = renderHook(() =>
      useSourceProps({ type: SourceType.CODE }, storyOf(), noEmit, '', undefined, true)
    );
    expect(result.current.code).toBe(written);
    expect(result.current.isLoading).toBeUndefined();
  });
});
