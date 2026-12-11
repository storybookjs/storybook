/// <reference path="../typings.d.ts" />

export * from './main.ts';
export {
  clearChannel,
  ensureChannel,
  getChannel,
  installNoopChannel,
  requireChannel,
  setChannel,
} from './channel-slot.ts';

export type {
  Listener,
  ChannelEvent,
  ChannelTransport,
  ChannelHandler,
  ChannelLike,
} from './types.ts';
