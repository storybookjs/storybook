import { GLOBALS_UPDATED, SET_GLOBALS, UPDATE_GLOBALS } from 'storybook/internal/core-events';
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
  const shared = new Map<string, unknown>();
  if (typeof initialGlobals === 'string' && names.length) {
    for (const [key, value] of Object.entries(parseArgsParam(initialGlobals))) {
      if (names.includes(key)) shared.set(key, value);
    }
  }
  const projects = new Map<string | undefined, Project>();
  const active = () => store.getState().refId;
  const current = () => projects.get(active())?.snapshot ?? empty;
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
    for (const [key, value] of [...project.selections, ...shared]) {
      // Toolbar options arrive before story preparation. Viewport and background options
      // also depend on story parameters, so wait for the prepared story to validate them.
      if (!project.ready && (!shared.has(key) || key === 'viewport' || key === 'backgrounds'))
        continue;
      if (
        project.startup &&
        Object.hasOwn(project.startup, key) &&
        dequal(project.startup[key], value)
      )
        continue;
      if (supports(snapshot, key, value, parameters) && !dequal(snapshot.userGlobals[key], value))
        patch[key] = value;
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
        const selections = names.includes(key) ? shared : project.selections;
        selections.set(key, value);
        changes[key] = value;
      }
      if (Object.keys(changes).length) send(changes);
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
      { globals, userGlobals, storyGlobals }: GlobalsUpdatedPayload
    ) {
      const meta = getEventMetadata(this, fullAPI);
      if (!meta || (!meta.ref && meta.sourceType !== 'local')) return;
      const id = meta.ref?.id;
      const project = projects.get(id);
      if (!project || !userGlobals) return;
      const first = !project.ready;
      // Preview hooks can also change user globals. Story overrides only affect globals.
      if (!first && id === active()) {
        for (const [key, value] of Object.entries(userGlobals)) {
          if (!dequal(project.snapshot.userGlobals[key], value)) {
            (names.includes(key) ? shared : project.selections).set(key, value);
          }
        }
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
  return { api, state: empty, activate };
}
