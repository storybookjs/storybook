import { beforeEach, describe, expect, it, vi } from 'vitest';

const Button = Object.assign((props: { label: string }) => props.label, {
  __docgenInfo: {
    props: { label: { required: true, tsType: { name: 'string' }, description: 'Its text' } },
  },
});

const inferredFromArgs = { name: 'label', type: { name: 'string' }, control: { type: 'text' } };
const inferredFromDocgen = {
  name: 'label',
  description: 'Its text',
  type: { name: 'string', required: true },
  table: { type: { summary: 'string' } },
  control: { type: 'text' },
};

const composeStoryOfDefinePreview = async () => {
  const { __definePreview } = await import('./preview.tsx');
  return __definePreview({ addons: [] })
    .meta({ component: Button })
    .story({ args: { label: 'Hello' } }).composed;
};

// The modules read the registered annotations when they are imported, and `definePreview` sets the
// project annotations that a portable story falls back to.
beforeEach(() => {
  vi.stubGlobal('__STORYBOOK_REACT_DOCS_ANNOTATIONS__', {});
  vi.stubGlobal('globalProjectAnnotations', undefined);
  vi.resetModules();
});

describe('the docs annotations', () => {
  it('are not composed into a preview made with definePreview', async () => {
    const story = await composeStoryOfDefinePreview();

    expect(story.argTypes).toEqual({ label: inferredFromArgs });
    expect(story.parameters.docs).toBeUndefined();
  });

  it('are not composed into a portable story', async () => {
    const { composeStory } = await import('./portable-stories.tsx');

    const story = composeStory({ args: { label: 'Hello' } }, { component: Button });

    expect(story.argTypes).toEqual({ label: inferredFromArgs });
    expect(story.parameters.docs).toBeUndefined();
  });

  it('are composed into a preview made with definePreview once their entries are loaded', async () => {
    await import('./entry-preview-argtypes.ts');
    await import('./entry-preview-docs.ts');

    const story = await composeStoryOfDefinePreview();

    expect(story.argTypes).toEqual({ label: inferredFromDocgen });
    expect(Object.keys(story.parameters.docs)).toEqual([
      'extractArgTypes',
      'extractComponentDescription',
      'story',
    ]);
  });
});
