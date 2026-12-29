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
  const applyQueryParams = vi.fn();
  channel.on(UPDATE_GLOBALS, update);
  const state = { refId: 'catalog' as string | undefined };
  const parameters = { viewport: { options: { phone: {} } } };
  const { api, activate, navigate } = createWorkspaceGlobals(
    {
      provider: { channel },
      store: { getState: () => state, setState: vi.fn() },
      fullAPI: { applyQueryParams, getCurrentStoryData: () => ({ parameters }) },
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
  return { api, select, load, emit, update, channel, applyQueryParams, navigate };
}
describe('workspace globals', () => {
  it('persists root globals only on root URLs when sharing is disabled', () => {
    const { load, select, channel, navigate, applyQueryParams } = setup([]);
    const change = (theme: string) =>
      channel.emit(GLOBALS_UPDATED, {
        globals: { theme },
        userGlobals: { theme },
        storyGlobals: {},
        initialGlobals: { theme: 'Light' },
      });
    change('Child');
    expect(applyQueryParams).not.toHaveBeenCalled();
    load();
    change('Dark');
    expect(applyQueryParams).toHaveBeenLastCalledWith({ globals: 'theme:Dark' }, { replace: true });
    select('catalog');
    navigate('theme:Dark', true);
    expect(applyQueryParams).toHaveBeenLastCalledWith({ globals: null }, { replace: true });
    change('Light');
    select();
    navigate(undefined, true);
    expect(applyQueryParams).toHaveBeenLastCalledWith({ globals: 'theme:Dark' }, { replace: true });
    expect(applyQueryParams).toHaveBeenCalledTimes(3);
  });

  it('replays shared history within a project without overwriting local choices or rewriting history', () => {
    const { api, emit, navigate, update, applyQueryParams } = setup(['theme']);
    api.updateGlobals({ theme: 'Dark', density: 'compact' });
    emit({ theme: 'Dark', density: 'compact' });
    update.mockClear();
    applyQueryParams.mockClear();
    navigate('theme:Dark', false);
    expect(update).not.toHaveBeenCalled();
    navigate('theme:Light;density:normal', false);
    expect(update).toHaveBeenCalledWith({
      globals: { theme: 'Light' },
      options: { target: 'storybook-ref-catalog' },
    });
    emit({ theme: 'Light', density: 'compact' });
    navigate('theme:Dark', false);
    expect(update).toHaveBeenLastCalledWith({
      globals: { theme: 'Dark' },
      options: { target: 'storybook-ref-catalog' },
    });
    expect(applyQueryParams).not.toHaveBeenCalled();
  });

  it('resets absent choices without erasing choices still in the URL', () => {
    const { emit, navigate, update, applyQueryParams } = setup(
      ['theme', 'viewport'],
      'theme:Dark;viewport.value:phone'
    );
    emit({ theme: 'Dark', viewport: { value: 'phone' } });
    update.mockClear();
    navigate('theme:Dark', false);
    expect(update.mock.calls[0][0].globals).toStrictEqual(
      expect.objectContaining({ viewport: undefined })
    );
    expect(Object.keys(update.mock.calls[0][0].globals)).toEqual(['viewport']);
    emit({ theme: 'Dark', viewport: undefined });
    navigate(undefined, false);
    expect(Object.keys(update.mock.calls[1][0].globals)).toEqual(['theme']);
    expect(update.mock.calls[1][0].globals.theme).toBeUndefined();
    expect(applyQueryParams).not.toHaveBeenCalled();
  });

  it('restores the last compatible selection on reload without replacing an incompatible preference', () => {
    const { emit, load, navigate, update, applyQueryParams } = setup(['theme'], 'theme:Dark');
    emit({ theme: 'Dark' });
    update.mockClear();
    navigate('theme:Sepia', false);
    expect(update).not.toHaveBeenCalled();
    load('catalog');
    expect(update).toHaveBeenCalledWith({
      globals: { theme: 'Dark' },
      options: { target: 'storybook-ref-catalog' },
    });
    emit({ theme: 'Dark' });
    load('other', ['Light', 'Sepia']);
    expect(update).toHaveBeenLastCalledWith({
      globals: { theme: 'Sepia' },
      options: { target: 'storybook-ref-other' },
    });
    expect(applyQueryParams).not.toHaveBeenCalled();
  });

  it('writes shared toolbar choices once and preserves them across incompatible projects', () => {
    const { api, emit, load, applyQueryParams } = setup(['theme', 'viewport']);
    api.updateGlobals({ density: 'compact' });
    expect(applyQueryParams).not.toHaveBeenCalled();
    api.updateGlobals({ theme: 'Dark', viewport: { value: 'phone' } });
    expect(applyQueryParams).toHaveBeenCalledWith(
      { globals: 'theme:Dark;viewport.value:phone' },
      { replace: true }
    );
    emit({ theme: 'Dark', viewport: { value: 'phone' } });
    load('other', ['Light']);
    expect(applyQueryParams).toHaveBeenCalledOnce();
    api.updateGlobals({ theme: undefined, viewport: undefined });
    expect(applyQueryParams).toHaveBeenLastCalledWith({ globals: null }, { replace: true });
  });

  it('does not promote a reset acknowledgement to a shared default', () => {
    const { api, emit, channel, applyQueryParams } = setup(['theme']);
    api.updateGlobals({ theme: 'Dark' });
    emit({ theme: 'Dark' });
    api.updateGlobals({ theme: undefined });
    channel.emit(GLOBALS_UPDATED, {
      initialGlobals: { theme: 'Light' },
      userGlobals: { theme: 'Light' },
      globals: { theme: 'Light' },
      storyGlobals: {},
    });
    expect(applyQueryParams).toHaveBeenCalledTimes(2);
    expect(applyQueryParams).toHaveBeenLastCalledWith({ globals: null }, { replace: true });
  });

  it('persists preview user changes but never story overrides or project-only state', () => {
    const { emit, applyQueryParams } = setup(['theme']);
    emit({ theme: 'Light', density: 'compact' }, { theme: 'Dark' });
    expect(applyQueryParams).not.toHaveBeenCalled();
    emit({ theme: 'Dark', density: 'compact' }, { theme: 'Light' });
    expect(applyQueryParams).toHaveBeenCalledWith({ globals: 'theme:Dark' }, { replace: true });
    emit({ theme: 'Light' });
    expect(applyQueryParams).toHaveBeenLastCalledWith(
      { globals: 'theme:Light' },
      { replace: true }
    );
  });

  it('replaces a shared choice from a link without dropping other shared choices', () => {
    const { api, applyQueryParams } = setup(['theme', 'locale'], 'theme:Dark;locale:en');
    expect(applyQueryParams).not.toHaveBeenCalled();
    api.updateGlobals({ theme: 'Light' });
    expect(applyQueryParams).toHaveBeenCalledWith(
      { globals: 'theme:Light;locale:en' },
      { replace: true }
    );
  });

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
