import { describe, expect, it } from 'vitest';

import { mergeServiceArgTypes } from './docgenServiceArgTypes.ts';

describe('mergeServiceArgTypes', () => {
  const payload = {
    id: 'button',
    name: 'Button',
    path: './Button.tsx',
    jsDocTags: {},
    stories: [],
    argTypes: {
      size: {
        name: 'size',
        type: { name: 'enum' as const, value: ['small', 'medium', 'large'] },
      },
      label: {
        name: 'label',
        type: { name: 'string' as const },
      },
    },
  };

  it('preserves enum control when story args include an enum value', () => {
    const result = mergeServiceArgTypes({
      payload,
      storyId: 'example-button--large',
      parameters: { __isArgsStory: true },
      initialArgs: { size: 'large', label: 'Button' },
      customArgTypes: {
        backgroundColor: { control: 'color' },
      },
    });

    expect(result.size?.type).toEqual({ name: 'enum', value: ['small', 'medium', 'large'] });
    expect(result.size?.control).toEqual({ type: 'radio' });
  });

  it('keeps user-authored argType overrides from annotations', () => {
    const result = mergeServiceArgTypes({
      payload,
      storyId: 'example-button--large',
      parameters: { __isArgsStory: true },
      initialArgs: { size: 'large', label: 'Button' },
      customArgTypes: {
        size: {
          description: 'How large should the button be?',
        },
      },
    });

    expect(result.size?.type).toEqual({ name: 'enum', value: ['small', 'medium', 'large'] });
    expect(result.size?.control).toEqual({ type: 'radio' });
    expect(result.size?.description).toBe('How large should the button be?');
  });

  it('respects user control overrides over inferred controls', () => {
    const result = mergeServiceArgTypes({
      payload,
      storyId: 'example-button--large',
      parameters: { __isArgsStory: true },
      initialArgs: { size: 'large', label: 'Button' },
      customArgTypes: {
        size: { control: 'select' },
      },
    });

    expect(result.size?.type).toEqual({ name: 'enum', value: ['small', 'medium', 'large'] });
    expect(result.size?.control).toBe('select');
  });

  it('preserves enum control when story args omit the enum prop', () => {
    const result = mergeServiceArgTypes({
      payload,
      storyId: 'example-button--primary',
      parameters: { __isArgsStory: true },
      initialArgs: { label: 'Button', primary: true },
      customArgTypes: {
        backgroundColor: { control: 'color' },
      },
    });

    expect(result.size?.type).toEqual({ name: 'enum', value: ['small', 'medium', 'large'] });
    expect(result.size?.control).toEqual({ type: 'radio' });
  });

  it('applies controls include to manual argTypes for a story that does not use args', () => {
    const result = mergeServiceArgTypes({
      payload: undefined,
      storyId: 'example-button--static',
      parameters: {
        __isArgsStory: false,
        controls: { include: ['visible'] },
      },
      customArgTypes: {
        visible: { control: 'text' },
        hidden: { control: 'boolean' },
      },
    });

    expect(Object.keys(result)).toEqual(['visible']);
    expect(result.visible?.control).toBe('text');
  });

  it('preserves server-provided argTypes when the args-story flag is undefined', () => {
    const result = mergeServiceArgTypes({
      payload,
      storyId: 'button',
      parameters: { __isArgsStory: undefined, controls: { exclude: ['label'] } },
    });

    expect(result).toEqual(payload.argTypes);
  });

  it('preserves server and extractor argTypes for a bare component with project controls', () => {
    const projectAnnotations = { parameters: { controls: { include: ['size'] } } };
    const extractedArgTypes = {
      disabled: { name: 'disabled', description: 'Disables the button' },
    };
    const result = mergeServiceArgTypes({
      payload,
      storyId: 'button',
      parameters: projectAnnotations.parameters,
      customArgTypes: extractedArgTypes,
    });

    expect(result).toEqual({ ...payload.argTypes, ...extractedArgTypes });
  });

  it('filters and infers controls for an args story', () => {
    const result = mergeServiceArgTypes({
      payload,
      storyId: 'button--primary',
      parameters: { __isArgsStory: true, controls: { include: ['size'] } },
    });

    expect(result).toEqual({
      size: {
        ...payload.argTypes.size,
        control: { type: 'radio' },
        options: ['small', 'medium', 'large'],
      },
    });
  });
});
