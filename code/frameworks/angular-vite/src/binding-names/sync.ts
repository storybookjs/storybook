import type { ChannelLike } from 'storybook/internal/channels';
import {
  ANGULAR_ARGS_DECLARATION_FILE,
  ANGULAR_ARGS_DECLARATION_HEADER,
  findConfigFile,
  referencesAngularArgsDeclaration,
  selectComponentEntriesByComponentId,
} from 'storybook/internal/common';
import {
  DOCS_RENDERED,
  STORY_INDEX_INVALIDATED,
  STORY_RENDERED,
} from 'storybook/internal/core-events';
import { getService } from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';
import type { StoryIndex } from 'storybook/internal/types';

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

import { join } from 'pathe';

import type { AngularBindingNamesDeclaration } from '../docgen/build-docgen.ts';
import {
  type ConfigLocation,
  latestBindingNames,
  renderBindingNames,
  sameDeclarations,
} from './render.ts';

export interface BindingNamesSyncOptions extends ConfigLocation {
  channel: Pick<ChannelLike, 'on' | 'once'>;
  getIndex: () => Promise<StoryIndex>;
}

const getDocgenService = () => getService('core/docgen', { internal: true });
type DocgenService = ReturnType<typeof getDocgenService>;

const firstRender = (channel: BindingNamesSyncOptions['channel']) =>
  new Promise<void>((resolve) => {
    channel.once(STORY_RENDERED, () => resolve());
    channel.once(DOCS_RENDERED, () => resolve());
  });

function createBackgroundExtraction(
  docgen: DocgenService,
  getIndex: BindingNamesSyncOptions['getIndex']
): () => Promise<void> {
  let running: Promise<void> | undefined;
  let isRequested = false;

  const goRound = async () => {
    const { entries } = await getIndex();
    for (const id of selectComponentEntriesByComponentId(Object.values(entries)).keys()) {
      if (docgen.queries.docgen.get({ id }) === undefined) {
        await docgen.commands.extractDocgen({ id }).catch(() => undefined);
      }
    }
  };

  return () => {
    isRequested = true;
    running ??= (async () => {
      try {
        while (isRequested) {
          isRequested = false;
          await goRound();
        }
      } finally {
        running = undefined;
      }
    })();
    return running;
  };
}

const replaceFile = (file: string, text: string) => {
  const temp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, text);
    renameSync(temp, file);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
};

function createDeclarationWriter(file: string): (text: string) => void {
  let failure: string | undefined;
  return (text) => {
    try {
      if (!existsSync(file) || !sameDeclarations(readFileSync(file, 'utf8'), text)) {
        replaceFile(file, text);
      }
      failure = undefined;
    } catch (error) {
      const message = `Storybook could not write ${file}: ${String(error)}`;
      if (message !== failure) {
        failure = message;
        logger.warn(message);
      }
    }
  };
}

const isReferencedByPreview = (configDir: string) => {
  const preview = findConfigFile('preview', configDir);
  return !!preview && referencesAngularArgsDeclaration(readFileSync(preview, 'utf8'));
};

export async function syncBindingNamesFile({
  channel,
  getIndex,
  ...location
}: BindingNamesSyncOptions): Promise<void> {
  if (!isReferencedByPreview(location.configDir)) {
    return;
  }
  const file = join(location.configDir, ANGULAR_ARGS_DECLARATION_FILE);
  const write = createDeclarationWriter(file);
  // A preview that references a missing file fails to compile.
  if (!existsSync(file)) {
    write(ANGULAR_ARGS_DECLARATION_HEADER);
  }

  await firstRender(channel);
  const docgen = getDocgenService();
  const extractMissing = createBackgroundExtraction(docgen, getIndex);

  let declarations = new Map<string, AngularBindingNamesDeclaration>();
  let isFollowing = false;
  const follow = () => {
    if (isFollowing) {
      return;
    }
    isFollowing = true;
    docgen.queries.docgenForAllComponents.subscribe({ detail: 'basic' }, ({ data }) => {
      if (data) {
        declarations = latestBindingNames(declarations, data);
        write(renderBindingNames([...declarations.values()], location));
      }
    });
  };
  const fill = () =>
    extractMissing().then(follow, (error: unknown) =>
      logger.debug(`Extracting Angular binding names stopped: ${String(error)}`)
    );

  channel.on(STORY_INDEX_INVALIDATED, () => void fill());
  await fill();
}
