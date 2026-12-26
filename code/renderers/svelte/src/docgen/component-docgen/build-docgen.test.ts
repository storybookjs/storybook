// @vitest-environment node
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { once } from 'storybook/internal/node-logger';
import { SvelteContentMapperMissingError } from 'storybook/internal/server-errors';

import { loadTestTypeScript } from '@storybook/component-meta-typescript/testing';
import { afterEach, expect, it, vi } from 'vitest';

import { buildDocgenPayload } from './build-docgen.ts';
import { SvelteComponentMetaManager } from './component-meta/svelte-project-manager.ts';

const typescript = await loadTestTypeScript('compiler');

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '__testfixtures__');

const payloadFor = (
  importPath: string,
  componentMetaManager = new SvelteComponentMetaManager(typescript)
) =>
  buildDocgenPayload(
    {
      entry: {
        id: 'button--primary',
        name: 'Primary',
        title: 'Button',
        type: 'story',
        subtype: 'story',
        importPath,
        tags: [],
      },
    },
    { componentMetaManager }
  );

it('asks for the props with the story file, whose imports docgen checks too', async () => {
  const componentMetaManager = new SvelteComponentMetaManager(typescript);
  const generateDocgen = vi.spyOn(componentMetaManager, 'generateDocgen');
  const story = join(fixtures, 'subcomponents/svelte-csf.stories.svelte');

  await payloadFor(story, componentMetaManager);

  expect(generateDocgen).toHaveBeenCalledWith(
    expect.any(String),
    { server: true },
    story,
    undefined
  );
});

it('documents the subcomponents a meta lists', async () => {
  const payload = await payloadFor(join(fixtures, 'subcomponents/svelte-csf.stories.svelte'));
  expect(payload?.subcomponents?.Icon).toMatchObject({
    name: 'Icon',
    argTypes: { name: { name: 'name', type: { name: 'string', required: true } } },
    apiDescription: expect.stringContaining('export interface IconProps {'),
  });
  expect(payload?.subcomponents?.Icon?.path).toBe(
    join(fixtures, 'subcomponents/Icon.svelte').replaceAll('\\', '/')
  );
});

it('gives a subcomponent a path inside a symlinked story folder', async () => {
  const linked = join(mkdtempSync(join(tmpdir(), 'svelte-docgen-')), 'stories');
  symlinkSync(join(fixtures, 'subcomponents'), linked, 'junction');

  const payload = await payloadFor(join(linked, 'svelte-csf.stories.svelte'));

  expect(payload?.subcomponents?.Icon?.path).toBe(
    join(linked, 'Icon.svelte').replaceAll('\\', '/')
  );
});

afterEach(() => {
  once.clear();
  vi.restoreAllMocks();
});

it('warns with one message per tsconfig when the Svelte content mapper is missing', async () => {
  once.clear();
  const warn = vi.spyOn(once, 'warn').mockImplementation(() => undefined);
  const componentMetaManager = new SvelteComponentMetaManager(typescript);
  const tsconfig = '/app/tsconfig.json';
  vi.spyOn(componentMetaManager, 'generateDocgen')
    .mockImplementationOnce((componentPath) => {
      throw new SvelteContentMapperMissingError({ componentPath, tsconfig });
    })
    .mockImplementationOnce(() => {
      throw new SvelteContentMapperMissingError({
        componentPath: '/app/src/Card.svelte',
        tsconfig,
      });
    });

  const story = join(fixtures, 'subcomponents/svelte-csf.stories.svelte');
  const first = await payloadFor(story, componentMetaManager);
  await payloadFor(story, componentMetaManager);

  expect(first?.error?.message).toContain('@sveltejs/ts-content-mapper');
  expect(warn).toHaveBeenCalledTimes(2);
  expect(warn.mock.calls[0][0]).toContain('@sveltejs/ts-content-mapper');
  expect(warn.mock.calls[0][0]).toContain(tsconfig);
  expect(warn.mock.calls[1][0]).toBe(warn.mock.calls[0][0]);
});
