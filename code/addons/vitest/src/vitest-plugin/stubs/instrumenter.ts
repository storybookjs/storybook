export const instrument = <TObj extends Record<string, any>>(obj: TObj): TObj => obj;

export const CallStates = {
  DONE: 'done',
  ERROR: 'error',
  ACTIVE: 'active',
  WAITING: 'waiting',
} as const;

export const EVENTS = {
  CALL: 'storybook/instrumenter/call',
  SYNC: 'storybook/instrumenter/sync',
  START: 'storybook/instrumenter/start',
  BACK: 'storybook/instrumenter/back',
  GOTO: 'storybook/instrumenter/goto',
  NEXT: 'storybook/instrumenter/next',
  END: 'storybook/instrumenter/end',
  FORCE_REMOUNT: 'storybook/instrumenter/force-remount',
} as const;
