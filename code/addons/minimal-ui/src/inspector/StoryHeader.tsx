import React from 'react';

import { Button } from 'storybook/internal/components';

import { DocumentIcon, EditorIcon } from '@storybook/icons';

import { useStorybookApi, useStorybookState } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

const FileName = styled.h3(({ theme }) => ({
  margin: 0,
  fontSize: theme.typography.size.s2,
  fontWeight: theme.typography.weight.bold,
  overflowWrap: 'anywhere',
}));

const Actions = styled.div({ display: 'flex', flexWrap: 'wrap', gap: 6 });

export const StoryHeader = () => {
  const api = useStorybookApi();
  const { index, refs, refId } = useStorybookState();
  const story = api.getCurrentStoryData();

  if (!story) {
    return null;
  }

  const { importPath } = story;
  const entries = (refId ? refs[refId]?.index : index) ?? {};
  const docs = Object.values(entries).find(
    (entry) => entry.type === 'docs' && entry.parent === story.parent
  );
  const canOpenInEditor = importPath && !refId && globalThis.CONFIG_TYPE === 'DEVELOPMENT';

  return (
    <>
      <FileName title={importPath}>{importPath?.split('/').at(-1) ?? story.name}</FileName>
      {(canOpenInEditor || docs) && (
        <Actions>
          {canOpenInEditor && (
            <Button ariaLabel={false} onClick={() => api.openInEditor({ file: importPath })}>
              <EditorIcon /> Open in editor
            </Button>
          )}
          {docs && (
            <Button
              ariaLabel={false}
              onClick={() => api.selectStory(docs.id, undefined, { ref: refId })}
            >
              <DocumentIcon /> Docs
            </Button>
          )}
        </Actions>
      )}
    </>
  );
};
