import React from 'react';

import {
  BookmarkHollowIcon,
  CommandIcon,
  ComponentIcon,
  DocumentIcon,
  FolderIcon,
  GlobeIcon,
  TimeIcon,
} from '@storybook/icons';

import { styled } from 'storybook/theming/emotion';

import type { Row } from './columns.ts';

const ICONS = {
  component: ComponentIcon,
  story: BookmarkHollowIcon,
  docs: DocumentIcon,
  command: CommandIcon,
  commands: CommandIcon,
  group: FolderIcon,
  ref: GlobeIcon,
  recent: TimeIcon,
};

export const KindIcon = styled(({ kind, ...props }: { kind: Row['kind']; className?: string }) => {
  const Icon = ICONS[kind];
  return <Icon aria-hidden {...props} />;
})(({ theme, kind }) => {
  const purple = theme.base === 'dark' ? '#B88DE0' : theme.color.purple;
  return {
    flex: 'none',
    color: {
      component: theme.color.secondary,
      story: theme.color.seafoam,
      docs: theme.color.gold,
      command: purple,
      commands: purple,
      group: purple,
      ref: theme.textMutedColor,
      recent: theme.textMutedColor,
    }[kind],
  };
});
