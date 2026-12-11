import * as _userEvent from '@testing-library/user-event';

import { instrument } from 'storybook/internal/instrumenter';

// This lines below are to prevent tsup doing stupid (not working) inline stuff, see:
// https://github.com/storybookjs/storybook/issues/25258

type _UserEvent = typeof _userEvent;

export interface UserEvent extends _UserEvent {}

export const uninstrumentedUserEvent = _userEvent.userEvent;

export const { userEvent }: { userEvent: UserEvent['userEvent'] } = instrument(
  { userEvent: _userEvent.userEvent },
  { intercept: true, getKeys: (obj) => Object.keys(obj).filter((key) => key !== 'eventWrapper') }
);
