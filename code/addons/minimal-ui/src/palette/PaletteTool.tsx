import React from 'react';

import { Button } from 'storybook/internal/components';

import { SearchIcon } from '@storybook/icons';

import { useStorybookApi } from 'storybook/manager-api';

import { setPaletteOpen } from './store.ts';

export const PaletteTool = () => {
  const api = useStorybookApi();
  return (
    <Button
      variant="ghost"
      padding="small"
      ariaLabel="Open command palette"
      shortcut={api.getShortcutKeys().search}
      onClick={() => setPaletteOpen(true)}
    >
      <SearchIcon />
    </Button>
  );
};
