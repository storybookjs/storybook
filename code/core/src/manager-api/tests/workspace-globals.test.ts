import { describe, expect, it, vi } from 'vitest';
import { GLOBALS_UPDATED, SET_GLOBALS, UPDATE_GLOBALS } from 'storybook/internal/core-events';
import type { Globals } from 'storybook/internal/types';
import { EventEmitter } from 'node:events';
import { getEventMetadata } from '../lib/events.ts';
import type { ModuleArgs } from '../lib/types.tsx';
import { createWorkspaceGlobals } from '../modules/workspace-globals.ts';

vi.mock('../lib/events.ts');

function setup(names: string[], initialGlobals?: string) {
  const channel = new EventEmitter();
  const update = vi.fn();
  channel.on(UPDATE_GLOBALS, update);
  const state = { refId: 'catalog' as string | undefined };
  const parameters = { viewport: { options: { phone: {} } } };
  const { api, activate } = createWorkspaceGlobals(
    {
      provider: { channel },
      store: { getState: () => state, setState: vi.fn() },
      fullAPI: { getCurrentStoryData: () => ({ parameters }) },
    } as unknown as ModuleArgs,
    names,
    initialGlobals
  );
  function select(id?: string) {
    state.refId = id;
    vi.mocked(getEventMetadata).mockReturnValue({
      sourceType: id ? 'external' : 'local',
      ref: id ? { id } : undefined,
    } as ReturnType<typeof getEventMetadata>);
    activate();
  }
  function emit(userGlobals: Globals, storyGlobals: Globals = {}) {
    channel.emit(GLOBALS_UPDATED, {
      globals: { ...userGlobals, ...storyGlobals },
      userGlobals,
      storyGlobals,
    });
  }
  function load(id?: string, items = ['Light', 'Dark']) {
    select(id);
    const globals = { theme: 'Light', density: 'normal', viewport: {}, backgrounds: {} };
    channel.emit(SET_GLOBALS, {
      globals,
      globalTypes: { theme: { toolbar: { items: items.map((value) => ({ value })) } } },
    });
    emit(globals);
  }
  load('catalog');
  return { api, select, load, emit, update, channel };
}
describe('workspace globals', () => {
  it('seeds only compatible shared URL choices before the first story update', () => {
    const { update, select, channel, emit } = setup(['theme'], 'theme:Dark;density:compact');
    expect(update).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledWith({
      globals: { theme: 'Dark' },
      options: { target: 'storybook-ref-catalog' },
    });
    update.mockClear();
    select('other');
    channel.emit(SET_GLOBALS, {
      globals: { theme: 'Light' },
      globalTypes: { theme: { toolbar: { items: ['Light'] } } },
    });
    emit({ theme: 'Light' });
    expect(update).not.toHaveBeenCalled();
    select('third');
    channel.emit(SET_GLOBALS, {
      globals: { theme: 'Light' },
      globalTypes: { theme: { toolbar: { items: ['Light', 'Dark'] } } },
    });
    expect(update).toHaveBeenCalledWith({
      globals: { theme: 'Dark' },
      options: { target: 'storybook-ref-third' },
    });
    emit({ theme: 'Light' });
    expect(update).toHaveBeenCalledOnce();
  });
  it('ignores missing, unsupported and unshared URL choices', () => {
    expect(
      setup(['theme', 'missing'], 'theme:Sepia;missing:1;density:compact').update
    ).not.toHaveBeenCalled();
    expect(setup([], 'theme:Dark').update).not.toHaveBeenCalled();
  });
  it('keeps selections independent by default and restores a reloaded preview', () => {
    const { api, load, emit, update } = setup([]);
    api.updateGlobals({ theme: 'Dark' });
    expect(update).toHaveBeenCalledWith({
      globals: { theme: 'Dark' },
      options: { target: 'storybook-ref-catalog' },
    });
    emit({ theme: 'Dark' });
    update.mockClear();
    load('checkout');
    expect(update).not.toHaveBeenCalled();
    load('catalog');
    expect(update).toHaveBeenCalledOnce();
  });
  it('shares supported choices with the host while retaining local settings', () => {
    const { api, load, update } = setup(['theme', 'viewport', 'backgrounds', 'missing']);
    api.updateGlobals({
      theme: 'Dark',
      density: 'compact',
      viewport: { value: 'phone' },
      backgrounds: { value: 'unknown' },
      missing: true,
    });
    update.mockClear();
    load();
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenNthCalledWith(1, {
      globals: { theme: 'Dark' },
      options: { target: 'storybook-preview-iframe' },
    });
    expect(update).toHaveBeenNthCalledWith(2, {
      globals: { viewport: { value: 'phone' } },
      options: { target: 'storybook-preview-iframe' },
    });
  });
  it('ignores unsupported choices and applies a new supported choice on return', () => {
    const { api, load, select, update } = setup(['theme', 'viewport']);
    api.updateGlobals({ theme: 'Sepia', viewport: { value: 'unknown' } });
    update.mockClear();
    load('checkout');
    expect(update).not.toHaveBeenCalled();
    select('catalog');
    api.updateGlobals({ theme: 'Dark' });
    select('checkout');
    expect(update).toHaveBeenLastCalledWith({
      globals: { theme: 'Dark' },
      options: { target: 'storybook-ref-checkout' },
    });
  });
  it('shares preview user changes without promoting story overrides', () => {
    const { api, emit, load, update } = setup(['theme']);
    emit({ theme: 'Dark' }, { theme: 'Light' });
    api.updateGlobals({ theme: 'Light', density: 'compact' });
    expect(update).toHaveBeenCalledWith({
      globals: { density: 'compact' },
      options: { target: 'storybook-ref-catalog' },
    });
    expect(api.getGlobals().theme).toBe('Light');
    expect(api.getUserGlobals().theme).toBe('Dark');
    load('checkout');
    expect(update).toHaveBeenCalledWith({
      globals: { theme: 'Dark' },
      options: { target: 'storybook-ref-checkout' },
    });
  });
});
