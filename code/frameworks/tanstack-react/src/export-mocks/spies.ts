import { fn } from 'storybook/internal/test/spy';

export type NavigationEvent = { to?: string; from?: string };

// Records navigation attempts on the story router; attempts to leave the story's route are blocked.
export const onNavigate = fn<(event: NavigationEvent) => void>().mockName('navigate');
