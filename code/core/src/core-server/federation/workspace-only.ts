import type { StorybookConfig } from 'storybook/internal/types';

export function isWorkspaceOnly(config: Partial<StorybookConfig>) {
  return (
    typeof config.features === 'object' &&
    config.features?.experimental_federation === true &&
    Array.isArray(config.projects) &&
    config.projects.length > 0 &&
    config.framework === undefined &&
    (config.stories === undefined || (Array.isArray(config.stories) && !config.stories.length))
  );
}
