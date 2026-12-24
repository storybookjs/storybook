import type { Options } from 'storybook/internal/types';

export function shouldOpenInBrowser(
  options: Pick<Options, 'ci' | 'open' | 'smokeTest'>,
  hasStoryIndexGenerator: boolean
) {
  return Boolean(hasStoryIndexGenerator && !options.smokeTest && options.open);
}
