import * as path from 'node:path';

import { afterEach, expect, it, vi } from 'vitest';

import type { IndexEntry, Options, StoryDocsProvider } from 'storybook/internal/types';

import {
  cleanup,
  createTempDir,
  writeFiles,
} from '../componentManifest/componentMeta/test-helpers.ts';
import { buildStoryDocsPayload } from './build-story-docs.ts';
import { experimental_storyDocsProvider } from './story-docs-preset.ts';

vi.mock('./build-story-docs.ts', { spy: true });

let tempDir: string | undefined;

afterEach(() => {
  vi.restoreAllMocks();
  if (tempDir) {
    cleanup(tempDir);
    tempDir = undefined;
  }
});

const setup = async (names: string[]) => {
  tempDir = createTempDir('story-docs-preset');
  const files = writeFiles(tempDir, {
    'ui/index.ts': names.map((name) => `export * from './${name}';`).join('\n'),
    ...Object.fromEntries(
      names.flatMap((name) => [
        [`ui/${name}.tsx`, `export const ${name} = () => null;`],
        [
          `${name}.stories.tsx`,
          `import { ${name} } from './ui';\nexport default { component: ${name} };\nexport const Primary = {};`,
        ],
      ])
    ),
  });
  vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
  const provider = await experimental_storyDocsProvider({ extract: async () => undefined }, {
    presets: { apply: async () => ({}) },
  } as unknown as Options);
  const entry = (name: string): IndexEntry => ({
    type: 'story',
    subtype: 'story',
    id: `${name.toLowerCase()}--primary`,
    name: 'Primary',
    title: name,
    importPath: `./${path.relative(tempDir!, files[`${name}.stories.tsx`])}`,
  });
  return { extract: (name: string) => provider.extract({ entry: entry(name) }) };
};

const readers = () =>
  vi.mocked(buildStoryDocsPayload).mock.calls.map(([, context]) => context?.reader);

it('builds the story docs requested together with one reader', async () => {
  const { extract } = await setup(['Button', 'Card']);

  const docs = await Promise.all(['Button', 'Card'].map(extract));

  expect(docs.map((payload) => Object.keys(payload?.stories ?? {}))).toEqual([
    ['button--primary'],
    ['card--primary'],
  ]);
  expect(readers()[0]).toBeDefined();
  expect(new Set(readers()).size).toBe(1);
});

it('reads the story docs requested later again', async () => {
  const { extract } = await setup(['Button']);

  await extract('Button');
  await extract('Button');

  expect(new Set(readers()).size).toBe(2);
});

it('fails only the request whose story docs cannot be built', async () => {
  const { extract } = await setup(['Button', 'Card']);
  const { buildStoryDocsPayload: build } =
    await vi.importActual<typeof import('./build-story-docs.ts')>('./build-story-docs.ts');
  vi.mocked(buildStoryDocsPayload).mockImplementation(async (input, context) => {
    if (input.entry.title === 'Button') {
      throw new Error('The story file cannot be read');
    }
    return build(input, context);
  });

  const [button, card] = await Promise.allSettled(['Button', 'Card'].map(extract));

  expect(button).toMatchObject({ status: 'rejected' });
  expect(card).toMatchObject({ status: 'fulfilled', value: { stories: expect.any(Object) } });
});
