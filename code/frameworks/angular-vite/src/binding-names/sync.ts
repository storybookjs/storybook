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

// Extracts every indexed component that has no payload at full detail, one after the other. The
// docgen worker answers in arrival order, so one request in flight is what bounds how long a story
// the user opens waits behind this. A call during a run makes that run go round once more.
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

// The temp file's name must not start with `preview`, which would rebuild the story index, and
// must not end like a TypeScript file, which the Angular compiler would pick up.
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
  let latest: string | undefined;
  return (text) => {
    if (text === latest) {
      return;
    }
    latest = text;
    const onDisk = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    const isCurrent =
      onDisk === undefined
        ? text === ANGULAR_ARGS_DECLARATION_HEADER
        : sameDeclarations(onDisk, text);
    if (!isCurrent) {
      replaceFile(file, text);
    }
  };
}

// A preview that references a missing file fails to compile, and nothing declared comes before the
// first extraction has gone round.
const recreateReferencedFile = (configDir: string, file: string) => {
  const preview = findConfigFile('preview', configDir);
  if (
    preview &&
    !existsSync(file) &&
    referencesAngularArgsDeclaration(readFileSync(preview, 'utf8'))
  ) {
    writeFileSync(file, ANGULAR_ARGS_DECLARATION_HEADER);
  }
};

// Keeps the declaration file equal to the binding names `core/docgen` holds, for the life of the
// dev server. Nothing is extracted before the preview has rendered once, and nothing declared is
// written before every indexed component was extracted once, so a file from an earlier session is
// never replaced by a part of itself. Rejects when `core/docgen` is not registered.
export async function syncBindingNamesFile({
  channel,
  getIndex,
  ...location
}: BindingNamesSyncOptions): Promise<void> {
  const file = join(location.configDir, ANGULAR_ARGS_DECLARATION_FILE);
  recreateReferencedFile(location.configDir, file);

  await firstRender(channel);
  // Every preset has registered its services by now, whatever order the hooks ran in.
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
    // At `basic` detail the query answers with every stored payload, and its load extracts only a
    // component that has no payload at all.
    docgen.queries.docgenForAllComponents.subscribe({ detail: 'basic' }, ({ data }) => {
      if (!data) {
        return;
      }
      declarations = latestBindingNames(declarations, data);
      try {
        write(renderBindingNames([...declarations.values()], location));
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
