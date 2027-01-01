import type { ChannelEvent } from './types.ts';

const timestamp = '2024-12-31T12:00:00.000Z';
const stamp = { seq: 1, runtimeId: 'preview', counter: 1 };

export const serializationCases = [
  {
    name: 'keeps an ISO string in an entry patch',
    event: {
      type: 'services:entry',
      from: 'preview',
      args: [
        {
          serviceId: 'timestamp',
          stamp,
          command: 'setTimestamp',
          patch: [{ op: 'add', path: '/timestamp', value: timestamp }],
        },
      ],
    },
  },
  {
    name: 'keeps an ISO string in a snapshot reply',
    event: {
      type: 'services:sync-reply',
      from: 'preview',
      args: [
        {
          serviceId: 'timestamp',
          runtimeId: stamp.runtimeId,
          frontier: { vector: { [stamp.runtimeId]: stamp.counter }, clock: stamp.seq },
          state: { timestamp },
        },
      ],
    },
  },
  {
    name: 'revives a Date as a Date',
    event: { type: 'test-date', from: 'preview', args: [new Date(timestamp)] },
  },
] satisfies { name: string; event: ChannelEvent }[];
