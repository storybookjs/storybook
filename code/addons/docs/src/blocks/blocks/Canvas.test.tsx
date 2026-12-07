// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SourceType } from 'storybook/internal/docs-tools';
import type { ModuleExport, PreparedStory } from 'storybook/internal/types';

import { Preview } from '../components';
import { Canvas } from './Canvas';
import { DocsContext } from './DocsContext';
import type { DocsContextProps } from './DocsContext';
import { SourceContext, UNKNOWN_ARGS_HASH } from './SourceContainer';
import type { SourceContextProps } from './SourceContainer';
import { Story } from './Story';
import { useServiceStoryLiveSnippet } from './use-service-story-docs.ts';

vi.mock('../components', { spy: true });
vi.mock('./Story', { spy: true });
vi.mock('./use-service-story-docs.ts', { spy: true });

type ReducedStoryContext = ReturnType<DocsContextProps['getStoryContext']>;

const SERVICE_SNIPPET = '<button type="button" class="storybook-button">Button</button>';
const EMITTED_SNIPPET = '<button type="button">Emitted</button>';

const serviceState = (snippet?: string) => ({
  data: snippet === undefined ? undefined : { snippet },
  error: undefined,
  status: 'success' as const,
  loadStatus: 'idle' as const,
  isPending: false,
  isSuccess: true,
  isError: false,
  isLoading: false,
  isInitialLoading: false,
  isRefreshing: false,
});

const createStoryAndContext = (sourceParams: Record<string, unknown> = {}, isArgsStory = true) => {
  const storyContext = {
    id: 'story--primary',
    parameters: {
      __isArgsStory: isArgsStory,
      docs: {
        source: {
          type: SourceType.DYNAMIC,
          language: 'html',
          ...sourceParams,
        },
      },
    },
    args: { primary: true, label: 'Button' },
    initialArgs: { primary: true, label: 'Button' },
    unmappedArgs: { primary: true, label: 'Button' },
  } as unknown as ReducedStoryContext;
  const story = {
    id: 'story--primary',
    parameters: storyContext.parameters,
    moduleExport: () => null,
  } as unknown as PreparedStory;
  return { story, storyContext };
};

const createMockDocsContext = (
  story: PreparedStory,
  storyContext: ReducedStoryContext
): DocsContextProps =>
  ({
    channel: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
    storyById: () => story,
    resolveOf: () => ({ type: 'story', story }),
    getStoryContext: () => storyContext,
  }) as unknown as DocsContextProps;

const renderCanvas = (
  docsContext: DocsContextProps,
  sourceContext: SourceContextProps,
  storyExport: ModuleExport,
  canvasProps: { source?: { code?: string } } = {}
) =>
  render(
    <DocsContext.Provider value={docsContext}>
      <SourceContext.Provider value={sourceContext}>
        <Canvas of={storyExport} {...canvasProps} />
      </SourceContext.Provider>
    </DocsContext.Provider>
  );

describe('Canvas source panel with server docgen', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.stubGlobal('FEATURES', { docgenServer: true });
    vi.mocked(Preview).mockImplementation(({ withSource }) => (
      <div data-testid="preview-source">{withSource?.code ?? ''}</div>
    ));
    vi.mocked(Story).mockImplementation(() => null);
    vi.mocked(useServiceStoryLiveSnippet).mockReturnValue(
      serviceState(SERVICE_SNIPPET) as unknown as ReturnType<typeof useServiceStoryLiveSnippet>
    );
  });

  it('shows the service snippet when server docgen is on', () => {
    const { story, storyContext } = createStoryAndContext();
    const docsContext = createMockDocsContext(story, storyContext);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, story.moduleExport);

    expect(screen.getByTestId('preview-source').textContent).toBe(SERVICE_SNIPPET);
  });

  it('applies the story transform to the service snippet', () => {
    const { story, storyContext } = createStoryAndContext({
      transform: (code: string) => `T:${code}`,
    });
    const docsContext = createMockDocsContext(story, storyContext);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, story.moduleExport);

    expect(screen.getByTestId('preview-source').textContent).toBe(`T:${SERVICE_SNIPPET}`);
  });

  it('shows an empty panel while the service has no snippet yet', () => {
    const { story, storyContext } = createStoryAndContext();
    const docsContext = createMockDocsContext(story, storyContext);
    vi.mocked(useServiceStoryLiveSnippet).mockReturnValue(
      serviceState(undefined) as unknown as ReturnType<typeof useServiceStoryLiveSnippet>
    );

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, story.moduleExport);

    expect(screen.getByTestId('preview-source').textContent).toBe('');
  });

  it('shows the emitted snippet when server docgen is off', () => {
    vi.stubGlobal('FEATURES', { docgenServer: false });
    const { story, storyContext } = createStoryAndContext();
    const docsContext = createMockDocsContext(story, storyContext);
    vi.mocked(useServiceStoryLiveSnippet).mockReturnValue(
      serviceState(undefined) as unknown as ReturnType<typeof useServiceStoryLiveSnippet>
    );

    renderCanvas(
      docsContext,
      {
        sources: {
          'story--primary': {
            [UNKNOWN_ARGS_HASH]: { code: EMITTED_SNIPPET },
          },
        },
      } as SourceContextProps,
      story.moduleExport
    );

    expect(screen.getByTestId('preview-source').textContent).toBe(EMITTED_SNIPPET);
  });

  it('shows the explicit source code prop instead of the service snippet', () => {
    const { story, storyContext } = createStoryAndContext();
    const docsContext = createMockDocsContext(story, storyContext);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, story.moduleExport, {
      source: { code: '<Explicit />' },
    });

    expect(screen.getByTestId('preview-source').textContent).toBe('<Explicit />');
  });

  it('shows the original source for a code type story', () => {
    const { story, storyContext } = createStoryAndContext({
      type: SourceType.CODE,
      originalSource: '<Original />',
    });
    const docsContext = createMockDocsContext(story, storyContext);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, story.moduleExport);

    expect(screen.getByTestId('preview-source').textContent).toBe('<Original />');
  });

  it('shows the original source for a non-args story with automatic source type', () => {
    const { story, storyContext } = createStoryAndContext(
      { type: SourceType.AUTO, originalSource: '<Original />' },
      false
    );
    const docsContext = createMockDocsContext(story, storyContext);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, story.moduleExport);

    expect(screen.getByTestId('preview-source').textContent).toBe('<Original />');
  });
});
