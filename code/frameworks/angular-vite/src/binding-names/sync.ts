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

import { join, relative } from 'pathe';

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

function createDeclarationWriter(file: string): (text: string) => boolean {
  let latest: string | undefined;
  return (text) => {
    if (text === latest) {
      return false;
    }
    latest = text;
    const onDisk = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    const isCurrent =
      onDisk === undefined
        ? text === ANGULAR_ARGS_DECLARATION_HEADER
        : sameDeclarations(onDisk, text);
    if (isCurrent) {
      return false;
    }
    replaceFile(file, text);
    return onDisk === undefined;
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
  const file = join(location.configDir, ANGULAR_ARGS_DECLARATION_FILE);
  const isReferenced = isReferencedByPreview(location.configDir);
  // A preview that references a missing file fails to compile.
  if (isReferenced && !existsSync(file)) {
    writeFileSync(file, ANGULAR_ARGS_DECLARATION_HEADER);
  }

  await firstRender(channel);
  const docgen = getDocgenService();
  const extractMissing = createBackgroundExtraction(docgen, getIndex);
  const write = createDeclarationWriter(file);

  let declarations = new Map<string, AngularBindingNamesDeclaration>();
  let isFollowing = false;
  const follow = () => {
    if (isFollowing) {
      return;
    }
    isFollowing = true;
    docgen.queries.docgenForAllComponents.subscribe({ detail: 'basic' }, ({ data }) => {
      if (!data) {
        return;
      }
      declarations = latestBindingNames(declarations, data);
      try {
        const isCreated = write(renderBindingNames([...declarations.values()], location));
        if (isCreated && !isReferenced) {
          logger.info(
            `Storybook wrote ${relative(location.workingDir, file)}, which types story args by the names that aliased inputs and outputs bind under. To load it from your preview file and tsconfig, run: npx storybook automigrate angular-vite-args-declaration`
          );
        }
      } catch (error) {
        logger.warn(`Storybook could not write ${file}: ${String(error)}`);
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
