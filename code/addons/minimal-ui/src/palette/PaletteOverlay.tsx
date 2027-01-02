import React, { useMemo } from 'react';

import { useStorybookApi, useStorybookState } from 'storybook/manager-api';

import { Palette } from './Palette.tsx';
import { createBrowser } from './columns.ts';
import { getCommands } from './commands.ts';
import { readRecent, useRecordRecent } from './recent.ts';
import { type Item, getCommandItems, getEntryItems, getEntryKey } from './search.ts';
import { setPaletteOpen, usePaletteOpen } from './store.ts';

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
  const commands = useMemo(() => getCommandItems(getCommands(api, state)), [api, state]);
  const items = useMemo(() => [...entries, ...commands], [entries, commands]);
  const browser = useMemo(() => {
    const recent = readRecent()
      .filter((key) => key !== currentKey)
      .flatMap((key) => entries.find((entry) => entry.key === key) ?? []);
    return createBrowser({ index, refs, entries, recent, commands });
  }, [commands, currentKey, entries, index, refs]);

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
      items={items}
      browser={browser}
      currentKey={currentKey}
      onSelect={onSelect}
      shortcut={api.getShortcutKeys().search}
    />
  );
};
