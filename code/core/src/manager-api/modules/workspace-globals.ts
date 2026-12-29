import { GLOBALS_UPDATED, SET_GLOBALS, UPDATE_GLOBALS } from 'storybook/internal/core-events';
import { buildArgsParam } from 'storybook/internal/router';
import type {
  Globals,
  GlobalsUpdatedPayload,
  SetGlobalsPayload,
  Parameters as StoryParameters,
} from 'storybook/internal/types';

import { dequal } from 'dequal';

import { DEFAULT_BACKGROUNDS } from '../../backgrounds/defaults.ts';
import { parseArgsParam } from '../../preview-api/modules/preview-web/parseArgsParam.ts';
import { MINIMAL_VIEWPORTS } from '../../viewport/defaults.ts';
import merge from '../lib/merge.ts';
import { getEventMetadata } from '../lib/events.ts';
import type { ModuleArgs } from '../lib/types.tsx';
import type { SubAPI, SubState } from './globals.ts';

type Snapshot = Required<SubState>;
type Project = {
  snapshot: Snapshot;
  ready: boolean;
  startup?: Globals;
  selections: Map<string, unknown>;
};
const empty: Snapshot = { globals: {}, userGlobals: {}, storyGlobals: {}, globalTypes: {} };

function supports(snapshot: Snapshot, key: string, value: unknown, parameters: StoryParameters) {
  if (!Object.hasOwn(snapshot.userGlobals, key) && !Object.hasOwn(snapshot.globalTypes, key))
    return false;
  if (key === 'viewport' || key === 'backgrounds') {
    const config = parameters[key];
    if (config?.disable) return false;
    const options =
      config?.options ?? (key === 'viewport' ? MINIMAL_VIEWPORTS : DEFAULT_BACKGROUNDS);
    const option =
      typeof value === 'string' ? value : (value as { value?: string } | undefined)?.value;
    return (
      option === undefined ||
      Object.hasOwn(options, option) ||
      (key === 'viewport' && /^\d{1,4}(?:px|pct)-\d{1,4}(?:px|pct)$/.test(option))
    );
  }
  const items = snapshot.globalTypes[key]?.toolbar?.items;
  return (
    value === undefined ||
    !items ||
    items.some((item) => (typeof item === 'string' ? item : item.value) === value)
  );
}

export function createWorkspaceGlobals(
  { store, provider, fullAPI }: Pick<ModuleArgs, 'store' | 'provider' | 'fullAPI'>,
  names: string[],
  initialGlobals?: string
) {
  // Without shared preferences, the ordinary globals parameter belongs to the root only.
  let rootParam: string | undefined;
  const shared = new Map<string, unknown>();
  const projects = new Map<string | undefined, Project>();
  function setShared(key: string, value: unknown) {
    shared.set(key, value);
    if (value === undefined) {
      for (const project of projects.values()) project.selections.delete(key);
    }
  }

  function restore(param?: string) {
    if (!names.length) return false;
    const saved = typeof param === 'string' ? parseArgsParam(param) : {};
    let changed = false;
    for (const key of names) {
      // Missing keys reset previously shared choices, never unrelated project globals.
      const value = Object.hasOwn(saved, key) ? saved[key] : undefined;
      if (dequal(shared.get(key), value)) continue;
      setShared(key, value);
      changed = true;
    }
    return changed;
  }
  restore(initialGlobals);

  const active = () => store.getState().refId;
  const current = () => projects.get(active())?.snapshot ?? empty;
  function remember(project: Project, changes: Globals) {
    let changed = false;
    for (const [key, value] of Object.entries(changes)) {
      if (!names.includes(key)) {
        project.selections.set(key, value);
      } else if (!shared.has(key) || !dequal(shared.get(key), value)) {
        setShared(key, value);
        changed = true;
      }
    }
    if (!changed) return;

    // An explicit choice can be the default in one project and an override in another.
    // Keep resets in memory for mounted previews but omit them from fresh links.
    const selections = Object.fromEntries([...shared].filter(([, value]) => value !== undefined));
    const globals = buildArgsParam({}, selections);
    fullAPI.applyQueryParams({ globals: globals || null }, { replace: true });
  }

  function send(globals: Globals) {
    const id = active();
    provider.channel?.emit(UPDATE_GLOBALS, {
      globals,
      options: { target: id ? 'storybook-ref-' + id : 'storybook-preview-iframe' },
    });
  }

  function activate() {
    const project = projects.get(active());
    const snapshot = project?.snapshot ?? empty;
    store.setState(snapshot);
    if (!project) return;
    const entry = project.ready ? fullAPI.getCurrentStoryData() : undefined;
    const parameters = entry?.parameters ?? {};
    const patch: Globals = Object.create(null);
    for (const [key, preference] of new Map([...project.selections, ...shared])) {
      // Toolbar options arrive before story preparation. Viewport and background options
      // also depend on story parameters, so wait for the prepared story to validate them.
      if (!project.ready && (!shared.has(key) || key === 'viewport' || key === 'backgrounds'))
        continue;
      // A reloaded preview may need its last compatible choice restored.
      let value = preference;
      if (!supports(snapshot, key, value, parameters)) {
        if (!project.selections.has(key)) continue;
        value = project.selections.get(key);
        if (!supports(snapshot, key, value, parameters)) continue;
      }
      if (
        project.startup &&
        Object.hasOwn(project.startup, key) &&
        dequal(project.startup[key], value)
      )
        continue;
      if (!dequal(snapshot.userGlobals[key], value)) patch[key] = value;
    }
    if (Object.keys(patch).length) {
      if (!project.ready) project.startup = patch;
      send(patch);
    }
  }

  const api: SubAPI = {
    getGlobals: () => current().globals,
    getGlobalTypes: () => current().globalTypes,
    getUserGlobals: () => current().userGlobals,
    getStoryGlobals: () => current().storyGlobals,
    updateGlobals(patch) {
      const project = projects.get(active());
      if (!project) return;
      const changes: Globals = Object.create(null);
      for (const [key, value] of Object.entries(patch)) {
        if (Object.hasOwn(project.snapshot.storyGlobals, key)) continue;
        changes[key] = value;
      }
      if (Object.keys(changes).length) {
        remember(project, changes);
        send(changes);
      }
    },
  };

  provider.channel?.on(
    SET_GLOBALS,
    function (
      this: Parameters<typeof getEventMetadata>[0],
      { globals, globalTypes }: SetGlobalsPayload
    ) {
      const meta = getEventMetadata(this, fullAPI);
      if (!meta || (!meta.ref && meta.sourceType !== 'local')) return;
      const id = meta.ref?.id;
      const snapshot = { globals, userGlobals: globals, storyGlobals: {}, globalTypes };
      projects.set(id, {
        snapshot,
        ready: false,
        selections: projects.get(id)?.selections ?? new Map(),
      });
      if (id === active()) activate();
    }
  );
  provider.channel?.on(
    GLOBALS_UPDATED,
    function (
      this: Parameters<typeof getEventMetadata>[0],
      { globals, userGlobals, storyGlobals, initialGlobals }: GlobalsUpdatedPayload
    ) {
      const meta = getEventMetadata(this, fullAPI);
      if (!meta || (!meta.ref && meta.sourceType !== 'local')) return;
      const id = meta.ref?.id;
      const project = projects.get(id);
      if (!project || !userGlobals) return;
      if (!names.length && !id && initialGlobals) {
        rootParam = buildArgsParam(initialGlobals, merge(initialGlobals, userGlobals)) || undefined;
        if (!active() && rootParam !== store.getState().customQueryParams?.globals) {
          fullAPI.applyQueryParams({ globals: rootParam ?? null }, { replace: true });
        }
      }
      const first = !project.ready;
      // Preview hooks can also change user globals. Story overrides only affect globals.
      if (!first && id === active()) {
        const changes: Globals = Object.create(null);
        for (const [key, value] of Object.entries(userGlobals)) {
          if (dequal(project.snapshot.userGlobals[key], value)) continue;
          // Restoring a project fallback is not a new workspace preference.
          if (
            shared.has(key) &&
            project.selections.has(key) &&
            dequal(project.selections.get(key), value)
          )
            continue;
          // Reset acknowledgements contain this preview's default, which may differ elsewhere.
          if (
            shared.has(key) &&
            shared.get(key) === undefined &&
            dequal(initialGlobals?.[key], value)
          )
            continue;
          changes[key] = value;
        }
        remember(project, changes);
      }
      for (const [key, value] of shared) {
        if (value !== undefined && dequal(userGlobals[key], value))
          project.selections.set(key, value);
      }
      project.ready = true;
      project.snapshot = { ...project.snapshot, globals, userGlobals, storyGlobals };
      if (id === active()) {
        if (first) activate();
        else store.setState(project.snapshot);
      }
      project.startup = undefined;
    }
  );
  function navigate(param: string | undefined, switched: boolean) {
    if (switched && !names.length) {
      const globals = active() ? undefined : rootParam;
      if (globals !== param)
        fullAPI.applyQueryParams({ globals: globals ?? null }, { replace: true });
    }
    // Toolbar writes already updated shared. Only replay a different history selection.
    if (restore(param) || switched) activate();
  }
  return { api, state: empty, activate, navigate };
}
