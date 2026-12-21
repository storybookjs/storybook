import type { userEvent } from '@testing-library/user-event';

export * from './spy.ts';
export * from './expect.ts';
export * from './dom.ts';
export * from './user-event.ts';

export type UserEventObject = ReturnType<typeof userEvent.setup>;

type ModuleMockOptions = {
  spy?: boolean;
};
type ReturnTypeOfModuleMocker = (
  path: string | Promise<unknown>,
  factory?: ModuleMockOptions
) => void;

export const sb: {
  mock: ReturnTypeOfModuleMocker;
} = {
  mock: () => {
    // noop
  },
};
