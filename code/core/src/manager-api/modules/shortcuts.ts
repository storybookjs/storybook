import {
  FORCE_REMOUNT,
  PREVIEW_KEYDOWN,
  SIDEBAR_OPEN_CONTEXT_MENU,
  STORIES_COLLAPSE_ALL,
  STORIES_EXPAND_ALL,
} from 'storybook/internal/core-events';

import copy from 'copy-to-clipboard';
import { isEqual } from 'es-toolkit/predicate';

import { logger } from 'storybook/internal/client-logger';
import type { KeyboardEventLike } from '../lib/shortcut.ts';
import { eventToShortcut, shortcutMatchesShortcut } from '../lib/shortcut.ts';
import type { ModuleFn } from '../lib/types.tsx';
import { focusableUIElements, isDesktopViewport } from './layout.ts';

const { navigator, document } = globalThis;

function wasFocusInElement(element: HTMLElement | null) {
  return document.activeElement && element?.contains(document.activeElement);
}

export const isMacLike = () =>
  navigator && navigator.platform ? !!navigator.platform.match(/(Mac|iPhone|iPod|iPad)/i) : false;
export const controlOrMetaKey = () => (isMacLike() ? 'meta' : 'control');

export function keys<O>(o: O) {
  return Object.keys(o!) as (keyof O)[];
}

export interface SubState {
  shortcuts: API_Shortcuts;
}

export interface SubAPI {
  /** Returns the current shortcuts. */
  getShortcutKeys(): API_Shortcuts;
  /** Returns the default shortcuts. */
  getDefaultShortcuts(): API_Shortcuts | API_AddonShortcutDefaults;
  /** Returns the shortcuts for addons. */
  getAddonsShortcuts(): API_AddonShortcuts;
  /** Returns the labels for addon shortcuts. */
  getAddonsShortcutLabels(): API_AddonShortcutLabels;
  /** Returns the default shortcuts for addons. */
  getAddonsShortcutDefaults(): API_AddonShortcutDefaults;
  /**
   * Sets the shortcuts to the given value.
   *
   * @param shortcuts The new shortcuts to set.
   * @returns A promise that resolves to the new shortcuts.
   */
  setShortcuts(
    update: API_Shortcuts | ((shortcuts: API_Shortcuts) => API_Shortcuts)
  ): Promise<API_Shortcuts>;
  /**
   * Sets the shortcut for the given action to the given value.
   *
   * @param action The action to set the shortcut for.
   * @param value The new shortcut to set.
   * @returns A promise that resolves to the new shortcut.
   */
  setShortcut(action: API_Action, value: API_KeyCollection): Promise<API_KeyCollection>;
  /**
   * Sets the shortcut for the given addon to the given value.
   *
   * @param addon The addon to set the shortcut for.
   * @param shortcut The new shortcut to set.
   * @returns A promise that resolves to the new addon shortcut.
   */
  setAddonShortcut(addon: string, shortcut: API_AddonShortcut): Promise<API_AddonShortcut>;
  /**
   * Restores all default shortcuts.
   *
   * @returns A promise that resolves to the new shortcuts.
   */
  restoreAllDefaultShortcuts(): Promise<API_Shortcuts>;
  /**
   * Restores the default shortcut for the given action.
   *
   * @param action The action to restore the default shortcut for.
   * @returns A promise that resolves to the new shortcut.
   */
  restoreDefaultShortcut(action: API_Action): Promise<API_KeyCollection>;
  /**
   * Replaces what a built-in shortcut does and keeps the keys the user chose for it. Returns a
   * function that brings back the built-in behavior.
   *
   * @experimental
   */
  experimental_overrideShortcutAction(action: API_Action, handler: () => void): () => void;
  /**
   * Handles a keydown event.
   *
   * @param event The event to handle.
   * @returns The name of the matched shortcut action, or `undefined` when no shortcut matches.
   */
  handleKeydownEvent(event: KeyboardEventLike): API_MatchableAction | undefined;
  /**
   * Handles a shortcut feature.
   *
   * @param feature The feature to handle.
   * @param event The event to handle.
   */
  handleShortcutFeature(feature: API_MatchableAction, event: KeyboardEventLike): void;
}

export type API_KeyCollection = string[];

export interface API_Shortcuts {
  fullScreen: API_KeyCollection;
  togglePanel: API_KeyCollection;
  panelPosition: API_KeyCollection;
  toggleNav: API_KeyCollection;
  toolbar: API_KeyCollection;
  search: API_KeyCollection;
  focusNav: API_KeyCollection;
  focusIframe: API_KeyCollection;
  focusPanel: API_KeyCollection;
  prevComponent: API_KeyCollection;
  nextComponent: API_KeyCollection;
  prevStory: API_KeyCollection;
  nextStory: API_KeyCollection;
  shortcutsPage: API_KeyCollection;
  aboutPage: API_KeyCollection;
  collapseAll: API_KeyCollection;
  expandAll: API_KeyCollection;
  remount: API_KeyCollection;
  openInEditor: API_KeyCollection;
  openInIsolation: API_KeyCollection;
  copyStoryLink: API_KeyCollection;
  goToPreviousLandmark: API_KeyCollection;
  goToNextLandmark: API_KeyCollection;
  contextMenu: API_KeyCollection;
  // TODO: bring this back once we want to add shortcuts for this
  // copyStoryName: API_KeyCollection;
}

export type API_Action = keyof API_Shortcuts;

/**
 * A built-in shortcut action, or the id of a shortcut that `setAddonShortcut` registers
 * (`` `${addon}-${actionName}` ``). The `(string & {})` member accepts an addon id and keeps the
 * autocompletion of the built-in names.
 */
export type API_MatchableAction = API_Action | (string & {});

interface API_AddonShortcut {
  label: string;
  defaultShortcut: API_KeyCollection;
  actionName: string;
  showInMenu?: boolean;
  action: (...args: any[]) => any;
}
type API_AddonShortcuts = Record<string, API_AddonShortcut>;
type API_AddonShortcutLabels = Record<string, string>;
type API_AddonShortcutDefaults = Record<string, API_KeyCollection>;

export const defaultShortcuts: API_Shortcuts = Object.freeze({
  fullScreen: ['alt', 'F'],
  togglePanel: ['alt', 'A'],
  panelPosition: ['alt', 'D'],
  toggleNav: ['alt', 'S'],
  toolbar: ['alt', 'T'],
  search: [controlOrMetaKey(), 'K'],
  focusNav: ['1'],
  focusIframe: ['2'],
  focusPanel: ['3'],
  prevComponent: ['alt', 'ArrowUp'],
  nextComponent: ['alt', 'ArrowDown'],
  prevStory: ['alt', 'ArrowLeft'],
  nextStory: ['alt', 'ArrowRight'],
  shortcutsPage: [controlOrMetaKey(), 'shift', ','],
  aboutPage: [controlOrMetaKey(), ','],
  collapseAll: [controlOrMetaKey(), 'shift', 'ArrowUp'],
  expandAll: [controlOrMetaKey(), 'shift', 'ArrowDown'],
  remount: ['alt', 'R'],
  openInEditor: ['alt', 'shift', 'E'],
  openInIsolation: ['alt', 'shift', 'I'],
  copyStoryLink: ['alt', 'shift', 'L'],
  goToPreviousLandmark: ['shift', 'F6'], // hardcoded in react-aria
  goToNextLandmark: ['F6'], // hardcoded in react-aria
  contextMenu: [controlOrMetaKey(), 'shift', 'U'],
  // TODO: bring this back once we want to add shortcuts for this
  // copyStoryName: ['alt', 'shift', 'C'],
});

const addonsShortcuts: API_AddonShortcuts = {};

function shouldSkipShortcut(event: KeyboardEvent) {
  const target = event.target as Element;
  if (
    /input|textarea|select/i.test(target.tagName) ||
    target.getAttribute('contenteditable') !== null
  ) {
    return true;
  }
  const dialogElement = target.closest('dialog[open]');
  if (dialogElement) {
    return true;
  }

  return false;
}

export const init: ModuleFn = ({ store, fullAPI, provider }) => {
  const actionOverrides = new Map<API_MatchableAction, () => void>();

  // A shortcut's focus move may have to wait for its target to mount (a region that was just
  // toggled on, or a button that replaces one toggled off). Only the latest move may complete:
  // an older one finishing later would pull focus away from wherever the user has moved it since.
  let pendingFocus: AbortController | undefined;
  const focusFromShortcut = (
    elementId: string,
    {
      onUnavailable,
      ...options
    }: { forceFocus?: boolean; select?: boolean; onUnavailable?: () => void } = {}
  ) => {
    pendingFocus?.abort();
    const controller = new AbortController();
    pendingFocus = controller;

    Promise.resolve(
      fullAPI.focusOnUIElement(elementId, { ...options, poll: true, signal: controller.signal })
    ).then((success) => {
      if (!success && !controller.signal.aborted) {
        onUnavailable?.();
      }
    });
  };

  const api: SubAPI = {
    // Getting and setting shortcuts
    getShortcutKeys(): API_Shortcuts {
      return store.getState().shortcuts;
    },
    getDefaultShortcuts(): API_Shortcuts | API_AddonShortcutDefaults {
      return {
        ...defaultShortcuts,
        ...api.getAddonsShortcutDefaults(),
      };
    },
    getAddonsShortcuts(): API_AddonShortcuts {
      return addonsShortcuts;
    },
    getAddonsShortcutLabels(): API_AddonShortcutLabels {
      const labels: API_AddonShortcutLabels = {};
      Object.entries(api.getAddonsShortcuts()).forEach(([actionName, { label }]) => {
        labels[actionName] = label;
      });

      return labels;
    },
    getAddonsShortcutDefaults(): API_AddonShortcutDefaults {
      const defaults: API_AddonShortcutDefaults = {};
      Object.entries(api.getAddonsShortcuts()).forEach(([actionName, { defaultShortcut }]) => {
        defaults[actionName] = defaultShortcut;
      });

      return defaults;
    },
    async setShortcuts(update) {
      const { shortcuts } = await store.setState(
        (state) => ({ shortcuts: typeof update === 'function' ? update(state.shortcuts) : update }),
        { persistence: 'permanent' }
      );
      return shortcuts;
    },
    async restoreAllDefaultShortcuts() {
      return api.setShortcuts(api.getDefaultShortcuts() as API_Shortcuts);
    },
    async setShortcut(action, value) {
      await api.setShortcuts((shortcuts) => ({ ...shortcuts, [action]: value }));
      return value;
    },
    async setAddonShortcut(addon: string, shortcut: API_AddonShortcut) {
      const id = `${addon}-${shortcut.actionName}`;
      const previous = addonsShortcuts[id];
      addonsShortcuts[id] = shortcut;
      // The store holds the key binding, which the user may have customised. A registration writes
      // it when it is new or its default changed, not to replace the binding with the default.
      const isRegistered =
        !!previous &&
        isEqual(previous.defaultShortcut, shortcut.defaultShortcut) &&
        id in (store.getState().shortcuts ?? {});
      if (!isRegistered) {
        await api.setShortcuts((shortcuts) => ({
          ...shortcuts,
          [id]: shortcut.defaultShortcut,
        }));
      }
      return shortcut;
    },
    async restoreDefaultShortcut(action) {
      const defaultShortcut = api.getDefaultShortcuts()[action];
      return api.setShortcut(action, defaultShortcut);
    },

    experimental_overrideShortcutAction(action, handler) {
      actionOverrides.set(action, handler);
      return () => {
        if (actionOverrides.get(action) === handler) {
          actionOverrides.delete(action);
        }
      };
    },

    // Listening to shortcut events
    handleKeydownEvent(event) {
      // Report no match while shortcuts are disabled. The capture listener stops propagation
      // for a matched shortcut, so a match here would swallow the key and run no action.
      if (!store.getState().ui.enableShortcuts) {
        return undefined;
      }
      const shortcut = eventToShortcut(event);
      const shortcuts = api.getShortcutKeys();
      const actions = keys(shortcuts);
      const matchedFeature = actions.find((feature: API_Action) => {
        if (!shortcutMatchesShortcut(shortcut!, shortcuts[feature])) {
          return false;
        }

        // Do not match the sidebar shortcuts while the sidebar is hidden.
        const isSidebarShortcutBlocked = fullAPI.getNavAvailability() === 'unavailable';
        if (
          isSidebarShortcutBlocked &&
          ['focusNav', 'search', 'toggleNav'].includes(feature) &&
          !actionOverrides.has(feature)
        ) {
          return false;
        }

        // An old addon or Storybook version can leave an orphaned binding in localStorage.
        // Such a binding must not match, because the capture listener then calls
        // stopPropagation() and the key reaches nothing else.
        if (!(feature in defaultShortcuts)) {
          return feature in addonsShortcuts;
        }
        return true;
      });
      if (matchedFeature) {
        api.handleShortcutFeature(matchedFeature, event);
      }
      return matchedFeature;
    },

    // warning: event might not have a full prototype chain because it may originate from the channel
    handleShortcutFeature(feature, event) {
      const state = store.getState();
      const {
        ui: { enableShortcuts },
        storyId,
        refId,
        viewMode,
      } = state;
      if (!enableShortcuts) {
        return;
      }

      const override = actionOverrides.get(feature);
      if (override) {
        event?.preventDefault?.();
        override();
        return;
      }

      const isSidebarShortcutBlocked = fullAPI.getNavAvailability() === 'unavailable';
      const isSidebarShortcutFeature = ['focusNav', 'search', 'toggleNav'].includes(feature);
      if (isSidebarShortcutBlocked && isSidebarShortcutFeature) {
        return;
      }

      // Event.prototype.preventDefault is missing when received from the MessageChannel.
      if (event?.preventDefault) {
        event.preventDefault();
      }
      switch (feature) {
        // Handled by @react-aria/interactions and useLandmarkIndicator
        case 'goToNextLandmark':
        case 'goToPreviousLandmark':
          break;

        case 'focusNav': {
          if (fullAPI.getIsFullscreen()) {
            fullAPI.toggleFullscreen(false);
          }
          if (!fullAPI.getIsNavShown()) {
            fullAPI.toggleNav(true);
          }
          focusFromShortcut(focusableUIElements.sidebarRegion, { forceFocus: true });
          break;
        }

        case 'search': {
          if (fullAPI.getIsFullscreen()) {
            fullAPI.toggleFullscreen(false);
          }
          if (!fullAPI.getIsNavShown()) {
            fullAPI.toggleNav(true);
          }

          setTimeout(() => {
            focusFromShortcut(focusableUIElements.storySearchField, { select: true });
          }, 0);
          break;
        }

        case 'focusIframe': {
          focusFromShortcut(focusableUIElements.previewRegion, { forceFocus: true });
          break;
        }

        case 'focusPanel': {
          if (fullAPI.getIsFullscreen()) {
            fullAPI.toggleFullscreen(false);
          }
          if (!fullAPI.getIsPanelShown()) {
            fullAPI.togglePanel(true);
          }
          focusFromShortcut(focusableUIElements.addonPanel, { forceFocus: true });
          break;
        }

        case 'nextStory': {
          fullAPI.jumpToStory(1);
          break;
        }

        case 'prevStory': {
          fullAPI.jumpToStory(-1);
          break;
        }

        case 'nextComponent': {
          fullAPI.jumpToSubtree(1);
          break;
        }

        case 'prevComponent': {
          fullAPI.jumpToSubtree(-1);
          break;
        }

        case 'fullScreen': {
          fullAPI.toggleFullscreen();
          break;
        }

        case 'togglePanel': {
          const wasPanelShown = fullAPI.getIsPanelShown();
          const panelElement = document.getElementById(focusableUIElements.addonPanel);

          fullAPI.togglePanel();

          if (wasPanelShown && wasFocusInElement(panelElement)) {
            focusFromShortcut(focusableUIElements.showAddonPanel, {
              // Fallback to body for predictable behavior.
              onUnavailable: () => document.body.focus(),
            });
          }

          if (!wasPanelShown) {
            focusFromShortcut(focusableUIElements.addonPanel, { forceFocus: true });
          }
          break;
        }

        case 'toggleNav': {
          const isDesktop = isDesktopViewport();
          const wasNavShown = fullAPI.getIsNavShown();
          const sidebarElement = document.getElementById(focusableUIElements.sidebarRegion);

          // `toggleNav` handles the mobile drawer itself; the focus management below is only
          // relevant for the desktop sidebar.
          fullAPI.toggleNav();

          if (isDesktop) {
            if (wasNavShown && wasFocusInElement(sidebarElement)) {
              focusFromShortcut(focusableUIElements.showSidebar, {
                // Fallback to body for predictable behavior.
                onUnavailable: () => document.body.focus(),
              });
            }

            if (!wasNavShown) {
              focusFromShortcut(focusableUIElements.sidebarRegion, { forceFocus: true });
            }
          }

          break;
        }

        case 'toolbar': {
          fullAPI.toggleToolbar();
          break;
        }

        case 'panelPosition': {
          if (fullAPI.getIsFullscreen()) {
            fullAPI.toggleFullscreen(false);
          }
          if (!fullAPI.getIsPanelShown()) {
            fullAPI.togglePanel(true);
          }

          fullAPI.togglePanelPosition();
          break;
        }

        case 'aboutPage': {
          fullAPI.navigate('/settings/about');
          break;
        }

        case 'shortcutsPage': {
          fullAPI.navigate('/settings/shortcuts');
          break;
        }
        case 'collapseAll': {
          fullAPI.emit(STORIES_COLLAPSE_ALL);
          break;
        }
        case 'expandAll': {
          fullAPI.emit(STORIES_EXPAND_ALL);
          break;
        }
        case 'contextMenu': {
          fullAPI.emit(SIDEBAR_OPEN_CONTEXT_MENU);
          break;
        }
        case 'remount': {
          fullAPI.emit(FORCE_REMOUNT, { storyId });
          break;
        }
        case 'openInEditor': {
          if (globalThis.CONFIG_TYPE === 'DEVELOPMENT') {
            fullAPI.openInEditor({
              file: fullAPI.getCurrentStoryData().importPath,
            });
          }
          break;
        }
        case 'openInIsolation': {
          if (storyId && viewMode === 'story') {
            const { previewHref } = fullAPI.getStoryHrefs(storyId, { refId });
            window.open(previewHref, '_blank', 'noopener,noreferrer');
          }
          break;
        }
        // TODO: bring this back once we want to add shortcuts for this
        // case 'copyStoryName': {
        //   const storyData = fullAPI.getCurrentStoryData();
        //   if (storyData.type === 'story') {
        //     copy(storyData.exportName);
        //   }
        //   break;
        // }
        case 'copyStoryLink': {
          if (storyId) {
            const { managerHref } = fullAPI.getStoryHrefs(storyId, { refId });
            copy(managerHref);
          }
          break;
        }
        default:
          if (feature in addonsShortcuts) {
            addonsShortcuts[feature].action();
          } else {
            logger.warn(`api.handleShortcutFeature called with unknown feature: ${feature}.`);
          }
          break;
      }
    },
  };

  const { shortcuts: persistedShortcuts = defaultShortcuts }: SubState = store.getState();
  const state: SubState = {
    // Any saved shortcuts that are still in our set of defaults
    shortcuts: keys(defaultShortcuts).reduce(
      (acc, key) => ({ ...acc, [key]: persistedShortcuts[key] || defaultShortcuts[key] }),
      defaultShortcuts
    ),
  };

  const initModule = () => {
    // Listen for keydown events in the manager.
    // The capture phase runs before React Aria and other component libraries call
    // stopPropagation(). Such a call stops every bubble-phase listener.
    // A matched shortcut also stops propagation. React Aria re-dispatches ArrowUp and ArrowDown
    // events, which would run the action twice and move the tree selection.
    // The landmark shortcuts (F6 and Shift+F6) are the exception. Storybook does nothing for
    // them, so React Aria must receive them.
    document.addEventListener(
      'keydown',
      (event: KeyboardEvent) => {
        if (!shouldSkipShortcut(event)) {
          const matched = api.handleKeydownEvent(event);
          if (matched && matched !== 'goToNextLandmark' && matched !== 'goToPreviousLandmark') {
            event.stopPropagation();
          }
        }
      },
      { capture: true }
    );

    // Escape is not part of the shortcut map. React Aria overlays (menus, popovers, modals)
    // handle Escape on the element and stop propagation when they consume it. This bubble-phase
    // listener therefore receives only the presses that no overlay claimed, and it exits
    // fullscreen. A capture-phase listener would close an overlay and exit fullscreen with one
    // press.
    window.addEventListener('keydown', (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !shouldSkipShortcut(event) &&
        store.getState().ui.enableShortcuts &&
        fullAPI.getIsFullscreen()
      ) {
        event.preventDefault();
        fullAPI.toggleFullscreen(false);
      }
    });

    // Also listen to keydown events sent over the channel
    provider.channel?.on(PREVIEW_KEYDOWN, (data: { event: KeyboardEventLike }) => {
      api.handleKeydownEvent(data.event);
      if (
        data.event.key === 'Escape' &&
        store.getState().ui.enableShortcuts &&
        fullAPI.getIsFullscreen()
      ) {
        fullAPI.toggleFullscreen(false);
      }

      // React Aria navigates landmarks on F6 / Shift+F6 (keys no shortcut can be bound to), but
      // only sees keydowns in the manager document. A press inside the preview is replayed on
      // the preview landmark, from where React Aria navigates exactly as it would for a press on
      // the preview iframe.
      if (data.event.key === 'F6') {
        const { key, altKey, ctrlKey, metaKey, shiftKey } = data.event;
        document.getElementById(focusableUIElements.previewRegion)?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key,
            altKey,
            ctrlKey,
            metaKey,
            shiftKey,
            cancelable: true,
          })
        );
      }
    });
  };

  return { api, state, init: initModule };
};
