import { expect, it } from 'vitest';

import { MissingBuilderError } from 'storybook/internal/server-errors';
import type { StorybookWorkspaceConfig } from 'storybook/internal/types';

import { getDevPreviewBuilderName } from '../utils/get-builders.ts';
import { isWorkspaceOnly } from './workspace-only.ts';

const workspace: StorybookWorkspaceConfig = {
  features: { experimental_federation: true },
  projects: ['packages/*', 'apps/*'],
};
it('only opts in a project-only root with federation enabled', () => {
  expect(isWorkspaceOnly(workspace)).toBe(true);
  expect(isWorkspaceOnly({ ...workspace, stories: [] })).toBe(true);
  expect(isWorkspaceOnly({ ...workspace, features: {} })).toBe(false);
  expect(isWorkspaceOnly({ ...workspace, projects: [] })).toBe(false);
  expect(isWorkspaceOnly({ ...workspace, projects: undefined })).toBe(false);
  expect(isWorkspaceOnly({ ...workspace, framework: '@storybook/html-vite' })).toBe(false);
  expect(isWorkspaceOnly({ ...workspace, stories: ['../*.stories.js'] })).toBe(false);
  expect(isWorkspaceOnly({ ...workspace, stories: async () => [] })).toBe(false);
});
it('requires a builder only for a root with a preview', () => {
  expect(getDevPreviewBuilderName(undefined, true)).toBeUndefined();
  expect(getDevPreviewBuilderName('@storybook/builder-vite', true)).toBeUndefined();
  expect(() => getDevPreviewBuilderName(undefined)).toThrow(MissingBuilderError);
  expect(getDevPreviewBuilderName({ name: '@storybook/builder-vite' })).toBe(
    '@storybook/builder-vite'
  );
});
