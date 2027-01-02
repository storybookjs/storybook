import type { API_HashEntry, API_IndexHash } from 'storybook/internal/types';

import {
  type CommandItem,
  type ComposedRef,
  type EntryItem,
  type Item,
  type Kind,
  getEntryKey,
} from './search.ts';

export interface Row {
  key: string;
  kind: Kind | 'group' | 'ref' | 'recent' | 'commands';
  name: string;
  /** What tells the row from others with its name, such as the folder of a component. */
  detail?: string;
  /** The stories in a component, or the components in a folder. */
  count?: number;
  /** What the row opens. A row without an item only leads to the next column. */
  item?: Item;
}

export interface Column {
  label: string;
  rows: Row[];
}

export interface Position {
  /** The keys of the rows from the first column on. Those past `depth` are the ones to return to. */
  path: string[];
  /** The column of the selected row. */
  depth: number;
}

export interface ShownColumn extends Column {
  /** The index of the row that is selected or leads to the selected one, or -1. */
  current: number;
}

export interface Browser {
  getColumns: (position: Position) => ShownColumn[];
  getPosition: (key: string | undefined) => Position;
}

interface BrowserOptions {
  index: API_IndexHash | undefined;
  refs: Record<string, ComposedRef>;
  entries: EntryItem[];
  recent: EntryItem[];
  commands: CommandItem[];
}

const RECENT = 'recent:';
const COMMANDS = 'commands:';

const getChildren = (entry: API_HashEntry): string[] =>
  'children' in entry ? (entry.children ?? []) : [];

/**
 * Only a folder that holds other folders gets a column of its own. The contents of the others are
 * listed with the name of the folder beside them, which saves a step on the way to a story.
 */
const hasColumn = (index: API_IndexHash, entry: API_HashEntry): boolean =>
  entry.type === 'root' ||
  entry.type === 'component' ||
  (entry.type === 'group' &&
    (!entry.parent || entry.children.some((id) => index[id]?.type === 'group')));

const countEntries = (index: API_IndexHash, ids: string[], type: 'component' | 'story'): number =>
  ids.reduce((count, id) => {
    const entry = index[id];
    if (!entry) {
      return count;
    }
    return entry.type === type ? count + 1 : count + countEntries(index, getChildren(entry), type);
  }, 0);

export const createBrowser = ({
  index = {},
  refs,
  entries,
  recent,
  commands,
}: BrowserOptions): Browser => {
  const items = new Map(entries.map((item) => [item.key, item]));
  const commandKeys = new Set(commands.map(({ key }) => key));
  const columns = new Map<string, Column>();
  const getIndex = (refId?: string) => (refId ? (refs[refId]?.index ?? {}) : index);
  const getRefKey = (refId: string) => `ref:${refId}`;

  const getEntryRows = (ids: string[], refId?: string, detail?: string): Row[] => {
    const hash = getIndex(refId);
    return ids.flatMap((id): Row[] => {
      const entry = hash[id];
      if (!entry) {
        return [];
      }
      if (entry.type === 'group' && !hasColumn(hash, entry)) {
        return getEntryRows(entry.children, refId, entry.name);
      }
      const key = getEntryKey(id, refId);
      const row = { key, name: entry.name, detail, item: items.get(key) };
      if (entry.type === 'story' || entry.type === 'docs') {
        return [
          { ...row, kind: entry.type },
          ...getEntryRows(getChildren(entry), refId, entry.name),
        ];
      }
      const isComponent = entry.type === 'component';
      const children = getChildren(entry);
      const count = countEntries(hash, children, isComponent ? 'story' : 'component');
      return [{ ...row, kind: isComponent ? 'component' : 'group', count: count || undefined }];
    });
  };

  const getTopRows = (refId?: string) =>
    getEntryRows(
      Object.values(getIndex(refId))
        .filter((entry) => !('parent' in entry && entry.parent))
        .map(({ id }) => id),
      refId
    );

  const toItemRow = (item: Item): Row => ({
    key: item.key,
    kind: item.kind,
    name: item.name,
    detail: item.path.at(-1),
    item,
  });

  const first: Column = {
    label: 'Folders',
    rows: [
      ...(recent.length ? [{ key: RECENT, kind: 'recent' as const, name: 'Recently opened' }] : []),
      ...(commands.length ? [{ key: COMMANDS, kind: 'commands' as const, name: 'Commands' }] : []),
      ...getTopRows(),
      ...Object.entries(refs).flatMap(([refId, { index: refIndex, title }]) =>
        Object.keys(refIndex ?? {}).length
          ? { key: getRefKey(refId), kind: 'ref' as const, name: title ?? refId }
          : []
      ),
    ],
  };

  const createColumn = ({ key, kind, name }: Row, refId?: string): Column | undefined => {
    switch (kind) {
      case 'recent':
        return { label: name, rows: recent.map(toItemRow) };
      case 'commands':
        return { label: name, rows: commands.map(toItemRow) };
      case 'ref':
        return { label: name, rows: getTopRows(key.slice(getRefKey('').length)) };
      case 'group':
      case 'component': {
        const id = refId ? key.slice(getEntryKey('', refId).length) : key;
        return {
          label: `${kind === 'component' ? 'Stories' : 'Components'} in ${name}`,
          rows: getEntryRows(getChildren(getIndex(refId)[id]), refId),
        };
      }
      default:
        return undefined;
    }
  };

  const openColumn = (row: Row, refId?: string) => {
    const column = columns.get(row.key) ?? createColumn(row, refId);
    if (column) {
      columns.set(row.key, column);
    }
    return column;
  };

  return {
    getColumns: ({ path, depth }) => {
      const shown: ShownColumn[] = [];
      let next: Column | undefined = first;
      let refId: string | undefined;
      while (next) {
        const rows: Row[] = next.rows;
        const key = shown.length <= depth ? path[shown.length] : undefined;
        const current = rows.findIndex((row) => row.key === key);
        shown.push({ ...next, current });
        const row: Row | undefined = rows[current];
        if (row?.kind === 'ref') {
          refId = row.key.slice(getRefKey('').length);
        }
        next = row && openColumn(row, refId);
      }
      return shown;
    },

    getPosition: (key) => {
      if (key && commandKeys.has(key)) {
        return { path: [COMMANDS, key], depth: 1 };
      }
      const item = (key ? items.get(key) : undefined) ?? entries[0];
      if (!item) {
        return { path: [], depth: 0 };
      }

      const { refId, entry } = item;
      const hash = getIndex(refId);
      const path = [item.key];
      let parent = entry.parent ? hash[entry.parent] : undefined;
      while (parent) {
        if (hasColumn(hash, parent)) {
          path.unshift(getEntryKey(parent.id, refId));
        }
        parent = 'parent' in parent && parent.parent ? hash[parent.parent] : undefined;
      }
      if (refId) {
        path.unshift(getRefKey(refId));
      }
      return { path, depth: path.length - 1 };
    },
  };
};

export const selectRow = ({ path }: Position, depth: number, { key }: Row): Position => ({
  path: path[depth] === key ? path : [...path.slice(0, depth), key],
  depth,
});

export type Direction = 'up' | 'down' | 'left' | 'right' | 'start' | 'end';

/**
 * Where a key leads. 'start' goes to the top of the column, and from there to the top of the first
 * one. It is the same position when there is nothing in that direction.
 */
export const move = (
  columns: ShownColumn[],
  position: Position,
  direction: Direction
): Position => {
  const { path, depth } = position;
  if (direction === 'left') {
    return depth > 0 ? { path, depth: depth - 1 } : position;
  }
  if (direction === 'right') {
    const rows = columns[depth + 1]?.rows ?? [];
    const row = rows.find(({ key }) => key === path[depth + 1]) ?? rows[0];
    return row ? selectRow(position, depth + 1, row) : position;
  }
  const { rows, current } = columns[depth];
  if (direction === 'start' && current <= 0 && columns[0].rows[0]) {
    return selectRow(position, 0, columns[0].rows[0]);
  }
  const target = { up: current - 1, down: current + 1, start: 0, end: rows.length - 1 }[direction];
  return rows[target] ? selectRow(position, depth, rows[target]) : position;
};
