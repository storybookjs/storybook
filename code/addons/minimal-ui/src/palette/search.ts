import type { API_HashEntry, API_IndexHash } from 'storybook/internal/types';

import Fuse from 'fuse.js';

import type { Command } from './commands.ts';

export const KINDS = ['component', 'story', 'docs', 'command'] as const;
export type Kind = (typeof KINDS)[number];

export interface EntryItem {
  kind: 'component' | 'story' | 'docs';
  key: string;
  name: string;
  path: string[];
  entry: Extract<API_HashEntry, { type: 'component' | 'story' | 'docs' }>;
  refId?: string;
}

export interface CommandItem {
  kind: 'command';
  key: string;
  name: string;
  path: string[];
  command: Command;
}

export type Item = EntryItem | CommandItem;

export interface ComposedRef {
  title?: string;
  index?: API_IndexHash;
}

const getPath = (index: API_IndexHash, entry: API_HashEntry): string[] => {
  const parent = 'parent' in entry && entry.parent ? index[entry.parent] : undefined;
  return parent ? [...getPath(index, parent), parent.name] : [];
};

const toEntryItems = (index: API_IndexHash, refId?: string, refTitle?: string): EntryItem[] =>
  Object.values(index).flatMap((entry) =>
    entry.type === 'component' || entry.type === 'story' || entry.type === 'docs'
      ? {
          kind: entry.type,
          key: getEntryKey(entry.id, refId),
          name: entry.name,
          path: [...(refTitle ? [refTitle] : []), ...getPath(index, entry)],
          entry,
          refId,
        }
      : []
  );

export const getEntryKey = (id: string, refId?: string) => (refId ? `${refId}:${id}` : id);

export const getEntryItems = (
  index: API_IndexHash | undefined,
  refs: Record<string, ComposedRef>
): EntryItem[] => [
  ...toEntryItems(index ?? {}),
  ...Object.entries(refs).flatMap(([refId, ref]) =>
    toEntryItems(ref.index ?? {}, refId, ref.title ?? refId)
  ),
];

export const getCommandItems = (commands: Command[]): CommandItem[] =>
  commands.map((command) => ({
    kind: 'command',
    key: `command:${command.id}`,
    name: command.label,
    path: [],
    command,
  }));

/** Searches with the settings of the search in the sidebar, so both find the same entries. */
export const createSearch = (items: Item[]) => {
  const fuse = new Fuse(items, {
    shouldSort: true,
    tokenize: true,
    findAllMatches: true,
    threshold: 0.2,
    location: 0,
    distance: 100,
    maxPatternLength: 32,
    minMatchCharLength: 1,
    keys: [
      { name: 'name', weight: 0.7 },
      { name: 'path', weight: 0.3 },
    ],
  });
  return (query: string) => fuse.search(query.trim()) as Item[];
};

export interface TextPart {
  text: string;
  isMatch: boolean;
}

/** Splits a name into the parts that the words of the query match and the parts between them. */
export const getTextParts = (name: string, query: string): TextPart[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const isMatch = Array.from(name, () => false);
  const lowerName = name.toLowerCase();
  words.forEach((word) => {
    const start = lowerName.indexOf(word);
    if (start !== -1) {
      isMatch.fill(true, start, start + word.length);
    }
  });

  return Array.from(name).reduce<TextPart[]>((parts, character, position) => {
    const last = parts.at(-1);
    if (last && last.isMatch === isMatch[position]) {
      last.text += character;
    } else {
      parts.push({ text: character, isMatch: isMatch[position] });
    }
    return parts;
  }, []);
};
