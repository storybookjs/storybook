import { describe, expect, it } from 'vitest';

import { SupportedRenderer } from 'storybook/internal/types';

import { join } from 'pathe';

import {
  addSvelteContentMapper,
  findSvelteTsconfigs,
  needsSvelteContentMapper,
} from './svelte-content-mapper.ts';

const PROJECT = '/project';

const projectWith = (files: Record<string, string>) => {
  const paths = Object.fromEntries(
    Object.entries(files).map(([name, content]) => [join(PROJECT, name), content])
  );
  return {
    exists: (path: string) => path in paths,
    read: async (path: string) => paths[path],
  };
};

describe('needsSvelteContentMapper', () => {
  it('sets up the mapper when the CLI installs TypeScript 7.1 for Svelte', () => {
    expect(needsSvelteContentMapper(SupportedRenderer.SVELTE, 'typescript@^7.1')).toBe(true);
  });

  it.each([
    [SupportedRenderer.SVELTE, 'typescript@^6'],
    [SupportedRenderer.SVELTE, undefined],
    [SupportedRenderer.REACT, 'typescript@^7.1'],
  ])('leaves %s with %s alone', (renderer, typeScriptPackage) => {
    expect(needsSvelteContentMapper(renderer, typeScriptPackage)).toBe(false);
  });
});

describe('findSvelteTsconfigs', () => {
  it("finds a SvelteKit project's tsconfig.json", async () => {
    const project = projectWith({
      'tsconfig.json': '{ "extends": "./.svelte-kit/tsconfig.json" }',
    });

    await expect(findSvelteTsconfigs(PROJECT, project)).resolves.toEqual([
      '/project/tsconfig.json',
    ]);
  });

  it('finds the configs a solution-style tsconfig.json references, without the root', async () => {
    const project = projectWith({
      'tsconfig.json': `{
        "files": [],
        "references": [{ "path": "./tsconfig.app.json" }, { "path": "./tsconfig.node.json" }]
      }`,
      'tsconfig.app.json': '{ "include": ["src/**/*.svelte"] }',
      'tsconfig.node.json': '{ "include": ["vite.config.ts"] }',
    });

    await expect(findSvelteTsconfigs(PROJECT, project)).resolves.toEqual([
      '/project/tsconfig.app.json',
      '/project/tsconfig.node.json',
    ]);
  });

  it('keeps a root that reads files itself, and resolves a reference to a folder', async () => {
    const project = projectWith({
      'tsconfig.json': '{ "include": ["src"], "references": [{ "path": "./packages/ui" }] }',
      'packages/ui/tsconfig.json': '{}',
    });

    await expect(findSvelteTsconfigs(PROJECT, project)).resolves.toEqual([
      '/project/tsconfig.json',
      '/project/packages/ui/tsconfig.json',
    ]);
  });

  it('falls back to jsconfig.json in a JavaScript project', async () => {
    const project = projectWith({ 'jsconfig.json': '{ "compilerOptions": { "checkJs": true } }' });

    await expect(findSvelteTsconfigs(PROJECT, project)).resolves.toEqual([
      '/project/jsconfig.json',
    ]);
  });

  it('finds nothing in a project without a tsconfig.json or jsconfig.json', async () => {
    await expect(findSvelteTsconfigs(PROJECT, projectWith({}))).resolves.toEqual([]);
  });
});

describe('addSvelteContentMapper', () => {
  it("adds the mapper to SvelteKit's tsconfig.json, and keeps its tabs and comments", () => {
    const tsconfig = [
      '{',
      '\t"extends": "./.svelte-kit/tsconfig.json",',
      '\t"compilerOptions": {',
      '\t\t"strict": true,',
      '\t\t"moduleResolution": "bundler"',
      '\t}',
      '\t// To make changes to top-level options such as include and exclude, we recommend extending',
      '\t// the generated config; see https://svelte.dev/docs/kit/configuration#typescript',
      '}',
      '',
    ].join('\n');

    expect(addSvelteContentMapper(tsconfig)).toMatchInlineSnapshot(`
      "{
      	"extends": "./.svelte-kit/tsconfig.json",
      	"compilerOptions": {
      		"strict": true,
      		"moduleResolution": "bundler"
      	},
      	"contentMappers": [
      		{
      			"package": "@sveltejs/ts-content-mapper"
      		}
      	]
      	// To make changes to top-level options such as include and exclude, we recommend extending
      	// the generated config; see https://svelte.dev/docs/kit/configuration#typescript
      }
      "
    `);
  });

  it('keeps the other content mappers', () => {
    const tsconfig = '{ "contentMappers": [{ "package": "@vue/content-mapper" }] }';

    expect(JSON.parse(addSvelteContentMapper(tsconfig)).contentMappers).toEqual([
      { package: '@vue/content-mapper' },
      { package: '@sveltejs/ts-content-mapper' },
    ]);
  });

  it('leaves a config that lists the mapper unchanged', () => {
    const tsconfig = '{ "contentMappers": [{ "package": "@sveltejs/ts-content-mapper" }] }';

    expect(addSvelteContentMapper(tsconfig)).toBe(tsconfig);
  });
});
