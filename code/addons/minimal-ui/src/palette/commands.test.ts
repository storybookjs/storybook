import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { API, State } from 'storybook/manager-api';

import { getCommands } from './commands.ts';

const { config } = vi.hoisted(() => ({ config: { minimalUi: {} as Record<string, boolean> } }));

vi.mock('storybook/manager-api', () => ({
  addons: { getConfig: () => config },
  types: { PANEL: 'panel' },
}));

const api = {
  getShortcutKeys: () => ({ toggleNav: ['alt', 'S'], 'my-addon/go': ['G'] }),
  getIsPanelShown: () => true,
  getIsNavShown: () => false,
  getIsFullscreen: () => false,
  getElements: () => ({ controls: { title: 'Controls' } }),
  getAddonsShortcuts: () => ({ 'my-addon/go': { label: 'Go', action: runAddonShortcut } }),
  togglePanel: vi.fn(),
  setSelectedPanel: vi.fn(),
} as unknown as API;
const runAddonShortcut = vi.fn();

const getState = (viewMode: string) =>
  ({ storyId: 'button--primary', viewMode, layout: { showToolbar: true } }) as unknown as State;

const getLabels = (viewMode: string) =>
  getCommands(api, getState(viewMode)).map(({ label }) => label);

const find = (label: string) =>
  getCommands(api, getState('story')).find((command) => command.label === label);

beforeEach(() => {
  config.minimalUi = {};
});

describe('getCommands', () => {
  it('names each toggle after what it does now', () => {
    expect(getLabels('story')).toEqual(
      expect.arrayContaining(['Show sidebar', 'Hide addons', 'Hide toolbar', 'Go full screen'])
    );
  });

  it('offers the commands for a story only on a story', () => {
    expect(getLabels('story')).toEqual(expect.arrayContaining(['Reload story', 'Open Controls']));
    expect(getLabels('docs')).not.toEqual(expect.arrayContaining(['Reload story']));
    expect(getLabels('docs')).not.toEqual(expect.arrayContaining(['Open Controls']));
  });

  it('offers the inspector unless it is turned off', () => {
    expect(getLabels('story')).toContain('Open Inspector');
    config.minimalUi = { inspector: false };
    expect(getLabels('story')).not.toContain('Open Inspector');
  });

  it('opens the panel of an addon', () => {
    find('Open Controls')?.run();
    expect(api.togglePanel).toHaveBeenCalledWith(true);
    expect(api.setSelectedPanel).toHaveBeenCalledWith('controls');
  });

  it('includes the shortcuts of other addons with their keys', () => {
    expect(find('Go')?.keys).toEqual(['G']);
    find('Go')?.run();
    expect(runAddonShortcut).toHaveBeenCalledOnce();
  });
});
