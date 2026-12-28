import type { Addon_BaseType, API_StoryEntry } from 'storybook/internal/types';

export function isAddonDisabled(
  { paramKey, disabled }: Pick<Addon_BaseType, 'paramKey' | 'disabled'>,
  parameters: API_StoryEntry['parameters']
) {
  return Boolean(
    (paramKey && parameters?.[paramKey]?.disable) ||
    (typeof disabled === 'function' ? disabled(parameters) : disabled)
  );
}
