import { describe, expect, it, vi } from 'vitest';

import type { ModuleArgs } from '../lib/types.tsx';
import { init as initModule } from '../modules/channel.ts';

const createApi = (refs: Record<string, object> = {}) => {
  const channel = { emit: vi.fn(), on: vi.fn(), off: vi.fn(), once: vi.fn() };
  const store = { getState: () => ({ refs }) };
  const { api } = initModule({ provider: { channel }, store } as unknown as ModuleArgs);
  return { api, channel };
};

const emittedTarget = (target?: string, refs?: Record<string, object>) => {
  const { api, channel } = createApi(refs);
  api.emit('someEvent', { storyId: 'a--b', ...(target && { options: { target } }) });
  return channel.emit.mock.calls[0][1].options?.target;
};

describe('channel API', () => {
  describe('emit', () => {
    it('addresses a bare ref id to the frame of that ref', () => {
      expect(emittedTarget('docs')).toBe('storybook-ref-docs');
    });

    it('addresses storybook_internal to the main preview frame', () => {
      expect(emittedTarget('storybook_internal')).toBe('storybook-preview-iframe');
    });

    it('keeps the id of the main preview frame', () => {
      expect(emittedTarget('storybook-preview-iframe')).toBe('storybook-preview-iframe');
    });

    it('keeps the id of a ref frame', () => {
      expect(emittedTarget('storybook-ref-docs')).toBe('storybook-ref-docs');
    });

    it('keeps the id of an instance frame', () => {
      expect(emittedTarget('storybook-instance-7')).toBe('storybook-instance-7');
      expect(emittedTarget('storybook-instance-7', { docs: {} })).toBe('storybook-instance-7');
    });

    it('addresses a ref whose id looks like an instance id to the frame of that ref', () => {
      const refs = { 'storybook-instance-lib': { url: 'https://lib.example' } };

      expect(emittedTarget('storybook-instance-lib', refs)).toBe(
        'storybook-ref-storybook-instance-lib'
      );
      expect(emittedTarget('storybook-ref-storybook-instance-lib', refs)).toBe(
        'storybook-ref-storybook-instance-lib'
      );
    });

    it('adds no target to an event without one', () => {
      const { api, channel } = createApi();

      api.emit('someEvent', { storyId: 'a--b' }, 'second');
      api.emit('otherEvent');

      expect(channel.emit).toHaveBeenNthCalledWith(1, 'someEvent', { storyId: 'a--b' }, 'second');
      expect(channel.emit).toHaveBeenNthCalledWith(2, 'otherEvent', undefined);
    });

    it('passes the other options and arguments through', () => {
      const { api, channel } = createApi();

      api.emit(
        'someEvent',
        { storyId: 'a--b', options: { target: 'docs', maxDepth: 3 } },
        'second'
      );

      expect(channel.emit).toHaveBeenCalledExactlyOnceWith(
        'someEvent',
        { storyId: 'a--b', options: { target: 'storybook-ref-docs', maxDepth: 3 } },
        'second'
      );
    });
  });
});
