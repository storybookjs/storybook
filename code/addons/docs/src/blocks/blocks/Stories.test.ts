import { describe, expect, it } from 'vitest';

import type { DocsParameters } from '../../types.ts';
import { resolveStoriesForceInitialArgs } from './Stories.tsx';

describe('resolveStoriesForceInitialArgs', () => {
  it('defaults to true when neither a prop nor a parameter is set', () => {
    expect(resolveStoriesForceInitialArgs({}, undefined)).toBe(true);
    expect(resolveStoriesForceInitialArgs({}, {})).toBe(true);
  });

  it('reads the docs.stories.forceInitialArgs parameter', () => {
    const parameters = { docs: { stories: { forceInitialArgs: false } } } as DocsParameters;
    expect(resolveStoriesForceInitialArgs({}, parameters)).toBe(false);

    const enabled = { docs: { stories: { forceInitialArgs: true } } } as DocsParameters;
    expect(resolveStoriesForceInitialArgs({}, enabled)).toBe(true);
  });

  it('lets a block prop override the parameter', () => {
    const disabled = { docs: { stories: { forceInitialArgs: false } } } as DocsParameters;
    expect(resolveStoriesForceInitialArgs({ forceInitialArgs: true }, disabled)).toBe(true);

    const enabled = { docs: { stories: { forceInitialArgs: true } } } as DocsParameters;
    expect(resolveStoriesForceInitialArgs({ forceInitialArgs: false }, enabled)).toBe(false);
  });
});
