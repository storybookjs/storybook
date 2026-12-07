// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SourceType } from 'storybook/internal/docs-tools';
import type { ModuleExport, PreparedStory } from 'storybook/internal/types';

import { Preview } from '../components';
import { Canvas } from './Canvas.tsx';
import { DocsContext } from './DocsContext.ts';
import type { DocsContextProps } from './DocsContext.ts';
import { SourceContext, UNKNOWN_ARGS_HASH } from './SourceContainer.tsx';
import type { SourceContextProps } from './SourceContainer.tsx';
import { Story } from './Story.tsx';
import { useServiceStoryLiveSnippet } from './use-service-story-docs.ts';

vi.mock('../components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components')>()),
  Preview: vi.fn(),
}));
vi.mock('./Story.tsx', { spy: true });
vi.mock('./use-service-story-docs.ts', { spy: true });

type ReducedStoryContext = ReturnType<DocsContextProps['getStoryContext']>;

const SERVICE_SNIPPET = '<button type="button" class="storybook-button">Button</button>';
const EMITTED_SNIPPET = '<button type="button">Emitted</button>';

const serviceState = (snippet?: string): ReturnType<typeof useServiceStoryLiveSnippet> => ({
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

type StoryEntry = {
  story: PreparedStory;
  storyContext: ReducedStoryContext;
  moduleExport: ModuleExport;
};

const createStoryAndContext = (
  id = 'story--primary',
  sourceParams: Record<string, unknown> = {},
  isArgsStory = true
): StoryEntry => {
  const storyContext = {
    id,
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
  const moduleExport = (() => null) as unknown as ModuleExport;
  const story = {
    id,
    parameters: storyContext.parameters,
    moduleExport,
  } as unknown as PreparedStory;
  return { story, storyContext, moduleExport };
};

const createMockDocsContext = (entries: StoryEntry[], primary: StoryEntry): DocsContextProps => {
  const byExport = new Map(entries.map((entry) => [entry.moduleExport, entry]));
  const byId = new Map(entries.map((entry) => [entry.story.id, entry]));
  return {
    channel: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
    storyById: () => primary.story,
    resolveOf: (of: unknown) => {
      if (of === 'story') {
        return { type: 'story', story: primary.story };
      }
      const entry = byExport.get(of as ModuleExport);
      return { type: 'story', story: entry ? entry.story : primary.story };
    },
    getStoryContext: (story: PreparedStory) =>
      byId.get(story.id)?.storyContext ?? primary.storyContext,
  } as unknown as DocsContextProps;
};

type CanvasTestProps = {
  of?: ModuleExport;
  source?: { of?: ModuleExport; code?: string; type?: SourceType };
  story?: { inline?: boolean; height?: string; autoplay?: boolean; __forceInitialArgs?: boolean };
};

const renderCanvas = (
  docsContext: DocsContextProps,
  sourceContext: SourceContextProps,
  canvasProps: CanvasTestProps = {}
) =>
  render(
    <DocsContext.Provider value={docsContext}>
      <SourceContext.Provider value={sourceContext}>
        <Canvas {...canvasProps} />
      </SourceContext.Provider>
    </DocsContext.Provider>
  );

describe('Canvas source panel with server docgen', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.stubGlobal('FEATURES', { docgenServer: true });
    vi.mocked(Preview).mockImplementation(({ withSource, children }) => (
      <div data-testid="preview-source">
        {withSource?.code ?? ''}
        {children}
      </div>
    ));
    vi.mocked(Story).mockImplementation(() => null);
    vi.mocked(useServiceStoryLiveSnippet).mockReturnValue(serviceState(SERVICE_SNIPPET));
  });

  it('shows the service snippet when server docgen is on', () => {
    const entry = createStoryAndContext();
    const docsContext = createMockDocsContext([entry], entry);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, { of: entry.moduleExport });

    expect(screen.getByTestId('preview-source').textContent).toBe(SERVICE_SNIPPET);
  });

  it('applies the story transform to the service snippet', () => {
    const entry = createStoryAndContext('story--primary', {
      transform: (code: string) => `T:${code}`,
    });
    const docsContext = createMockDocsContext([entry], entry);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, { of: entry.moduleExport });

    expect(screen.getByTestId('preview-source').textContent).toBe(`T:${SERVICE_SNIPPET}`);
  });

  it('shows an empty panel while the service has no snippet yet', () => {
    const entry = createStoryAndContext();
    const docsContext = createMockDocsContext([entry], entry);
    vi.mocked(useServiceStoryLiveSnippet).mockReturnValue(serviceState(undefined));

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, { of: entry.moduleExport });

    expect(screen.getByTestId('preview-source').textContent).toBe('');
  });

  it('shows the emitted snippet when server docgen is off', () => {
    vi.stubGlobal('FEATURES', { docgenServer: false });
    const entry = createStoryAndContext();
    const docsContext = createMockDocsContext([entry], entry);

    renderCanvas(
      docsContext,
      {
        sources: {
          'story--primary': {
            [UNKNOWN_ARGS_HASH]: { code: EMITTED_SNIPPET },
          },
        },
      } as SourceContextProps,
      { of: entry.moduleExport }
    );

    expect(screen.getByTestId('preview-source').textContent).toBe(EMITTED_SNIPPET);
    expect(useServiceStoryLiveSnippet).not.toHaveBeenCalled();
  });

  it('shows the explicit source code prop instead of the service snippet', () => {
    const entry = createStoryAndContext();
    const docsContext = createMockDocsContext([entry], entry);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, {
      of: entry.moduleExport,
      source: { code: '<Explicit />' },
    });

    expect(screen.getByTestId('preview-source').textContent).toBe('<Explicit />');
  });

  it('shows the original source for a code type story', () => {
    const entry = createStoryAndContext('story--primary', {
      type: SourceType.CODE,
      originalSource: '<Original />',
    });
    const docsContext = createMockDocsContext([entry], entry);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, { of: entry.moduleExport });

    expect(screen.getByTestId('preview-source').textContent).toBe('<Original />');
  });

  it('shows the original source for a non-args story with automatic source type', () => {
    const entry = createStoryAndContext(
      'story--primary',
      { type: SourceType.AUTO, originalSource: '<Original />' },
      false
    );
    const docsContext = createMockDocsContext([entry], entry);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, { of: entry.moduleExport });

    expect(screen.getByTestId('preview-source').textContent).toBe('<Original />');
  });

  it('shows the service snippet for an args story with automatic source type', () => {
    const entry = createStoryAndContext('story--primary', {
      type: SourceType.AUTO,
      originalSource: '<Original />',
    });
    const docsContext = createMockDocsContext([entry], entry);

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, { of: entry.moduleExport });

    expect(screen.getByTestId('preview-source').textContent).toBe(SERVICE_SNIPPET);
  });

  it('prefers the service snippet when both an emitted and a service snippet exist', () => {
    const entry = createStoryAndContext();
    const docsContext = createMockDocsContext([entry], entry);

    renderCanvas(
      docsContext,
      {
        sources: {
          'story--primary': {
            [UNKNOWN_ARGS_HASH]: { code: EMITTED_SNIPPET },
          },
        },
      } as SourceContextProps,
      { of: entry.moduleExport }
    );

    expect(screen.getByTestId('preview-source').textContent).toBe(SERVICE_SNIPPET);
  });

  it('passes story options through to the preview and the story', () => {
    const entry = createStoryAndContext();
    const docsContext = createMockDocsContext([entry], entry);
    let previewInline: boolean | undefined;
    let storyHeight: string | undefined;
    vi.mocked(Preview).mockImplementation(({ inline, withSource, children }) => {
      previewInline = inline;
      return (
        <div data-testid="preview-source">
          {withSource?.code ?? ''}
          {children}
        </div>
      );
    });
    vi.mocked(Story).mockImplementation((props) => {
      storyHeight = props.height;
      return null;
    });

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, {
      of: entry.moduleExport,
      story: { inline: true, height: '200px' },
    });

    expect(previewInline).toBe(true);
    expect(storyHeight).toBe('200px');
  });

  it('shows the other story snippet when the source points at another story', () => {
    const primary = createStoryAndContext('story--primary');
    const other = createStoryAndContext('story--other');
    const docsContext = createMockDocsContext([primary, other], primary);
    vi.mocked(useServiceStoryLiveSnippet).mockImplementation((story: PreparedStory) =>
      serviceState(`snippet-${story.id}`)
    );

    renderCanvas(docsContext, { sources: {} } as SourceContextProps, {
      source: { of: other.moduleExport },
    });

    expect(screen.getByTestId('preview-source').textContent).toBe('snippet-story--other');
  });
});
