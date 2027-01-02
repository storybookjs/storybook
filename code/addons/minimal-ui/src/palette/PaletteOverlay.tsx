import React, { useMemo } from 'react';

import { useStorybookApi, useStorybookState } from 'storybook/manager-api';

import { Palette } from './Palette.tsx';
import { getCommands } from './commands.ts';
import { readRecent, useRecordRecent } from './recent.ts';
import { type Item, getCommandItems, getEntryItems, getEntryKey } from './search.ts';
import { setPaletteOpen, usePaletteOpen } from './store.ts';

/** The commands listed before the user types. The others show up in the results. */
const SUGGESTED_COMMANDS = [
  'next-story',
  'previous-story',
  'next-component',
  'previous-component',
  'sidebar',
  'panel',
];

export const PaletteOverlay = () => {
  const isOpen = usePaletteOpen();
  const { storyId, refId, viewMode } = useStorybookState();
  const isEntry = viewMode === 'story' || viewMode === 'docs';
  useRecordRecent(isEntry && storyId ? getEntryKey(storyId, refId) : undefined);

  return isOpen ? <OpenPalette currentKey={getEntryKey(storyId, refId)} /> : null;
};

const OpenPalette = ({ currentKey }: { currentKey: string }) => {
  const api = useStorybookApi();
  const state = useStorybookState();
  const { index, refs } = state;

  const entries = useMemo(() => getEntryItems(index, refs), [index, refs]);
  const commands = getCommandItems(getCommands(api, state));
  const recent = readRecent()
    .filter((key) => key !== currentKey)
    .flatMap((key) => entries.find((entry) => entry.key === key) ?? [])
    .slice(0, 4);

  const onSelect = (item: Item) => {
    setPaletteOpen(false);
    if (item.kind === 'command') {
      item.command.run();
    } else {
      api.selectStory(item.entry.id, undefined, { ref: item.refId });
    }
  };

  return (
    <Palette
      open
      onOpenChange={setPaletteOpen}
      items={[...entries, ...commands]}
      recent={recent}
      suggestions={commands.filter(({ command }) => SUGGESTED_COMMANDS.includes(command.id))}
      onSelect={onSelect}
      shortcut={api.getShortcutKeys().search}
    />
  );
};
