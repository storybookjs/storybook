import React from 'react';

import { Button } from 'storybook/internal/components';

import { DocumentIcon, EditorIcon } from '@storybook/icons';

import { shortcutToHumanString, useStorybookApi } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import type { EntryItem, Item } from './search.ts';

const Title = styled.h3(({ theme }) => ({
  margin: 0,
  fontSize: theme.typography.size.s3,
  fontWeight: theme.typography.weight.bold,
  overflowWrap: 'anywhere',
}));

const Text = styled.p(({ theme }) => ({
  margin: '4px 0 0',
  fontSize: theme.typography.size.s2,
  color: theme.textMutedColor,
  overflowWrap: 'anywhere',
}));

const Actions = styled.div({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 4,
  margin: '14px 0 0 -7px',
});

const SectionTitle = styled.h4(({ theme }) => ({
  margin: '18px 0 6px',
  fontSize: theme.typography.size.s1,
  fontWeight: theme.typography.weight.bold,
  color: theme.textMutedColor,
}));

const Stories = styled.ul(({ theme }) => ({
  listStyle: 'none',
  margin: 0,
  padding: 0,
  fontSize: theme.typography.size.s2,
  lineHeight: '24px',
}));

const StoryButton = styled(Button)({ marginLeft: -7, maxWidth: '100%' });

const MAX_STORIES = 8;

interface PreviewPaneProps {
  item: Item;
  items: Item[];
  onSelect: (item: Item) => void;
}

export const PreviewPane = ({ item, items, onSelect }: PreviewPaneProps) => {
  const api = useStorybookApi();

  if (item.kind === 'command') {
    const { keys } = item.command;
    return (
      <>
        <Title>{item.name}</Title>
        {keys && <Text>Shortcut: {shortcutToHumanString(keys)}</Text>}
      </>
    );
  }

  const { entry, refId } = item;
  const componentId = entry.type === 'component' ? entry.id : entry.parent;
  const siblings = items.filter(
    (other): other is EntryItem =>
      other.kind !== 'command' &&
      other.kind !== 'component' &&
      other.refId === refId &&
      other.entry.type !== 'component' &&
      other.entry.parent === componentId
  );
  const docs = siblings.find(({ kind }) => kind === 'docs');
  const stories = siblings.filter(({ kind }) => kind === 'story');
  const importPath = entry.importPath ?? siblings[0]?.entry.importPath;
  const canOpenInEditor = importPath && !refId && globalThis.CONFIG_TYPE === 'DEVELOPMENT';

  return (
    <>
      <Title>{item.name}</Title>
      <Text>{item.path.join(' / ')}</Text>
      <Actions>
        {canOpenInEditor && (
          <Button
            ariaLabel={false}
            variant="ghost"
            padding="small"
            onClick={() => api.openInEditor({ file: importPath })}
          >
            <EditorIcon /> Open in editor
          </Button>
        )}
        {docs && docs !== item && (
          <Button ariaLabel={false} variant="ghost" padding="small" onClick={() => onSelect(docs)}>
            <DocumentIcon /> Documentation
          </Button>
        )}
      </Actions>
      {item.kind === 'component' && stories.length > 0 && (
        <>
          <SectionTitle>
            {stories.length} {stories.length === 1 ? 'story' : 'stories'}
          </SectionTitle>
          <Stories>
            {stories.slice(0, MAX_STORIES).map((story) => (
              <li key={story.key}>
                <StoryButton
                  ariaLabel={false}
                  variant="ghost"
                  padding="small"
                  onClick={() => onSelect(story)}
                >
                  {story.name}
                </StoryButton>
              </li>
            ))}
            {stories.length > MAX_STORIES && <li>and {stories.length - MAX_STORIES} more</li>}
          </Stories>
        </>
      )}
    </>
  );
};
