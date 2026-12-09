import type { IndexEntry } from 'storybook/internal/types';

import { cp, mkdtemp, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it, vi } from 'vitest';

import { AngularComponentMetaManager } from '@storybook/angular-cm';
import { loadTestTypeScript } from '@storybook/component-meta-typescript/testing';
import { buildStoryComponentsPayload } from './story-components.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '__testfixtures__');

const scratchDirs: string[] = [];
afterAll(() => Promise.all(scratchDirs.map((dir) => rm(dir, { recursive: true, force: true }))));

describe.each(['compiler', 'native'] as const)('with the %s API of TypeScript', (api) => {
  const storyComponentsOf = async (storyPath: string, title: string) => {
    const entry: IndexEntry = {
      id: `${title.toLowerCase()}--default`,
      name: 'Default',
      title,
      type: 'story',
      subtype: 'story',
      importPath: relative(process.cwd(), storyPath),
    };
    const manager = new AngularComponentMetaManager(await loadTestTypeScript(api));
    try {
      return buildStoryComponentsPayload(
        { entry, storyComponents: true },
        { manager, logger: { warn: vi.fn(), debug: vi.fn() }, resolvePath: () => storyPath }
      );
    } finally {
      manager.dispose();
    }
  };

  // A cold TS program (lib + @angular/core types) can outrun the 10s default timeout on CI.
  it('answers every component the templates of a story file can name, by its selector', async () => {
    const payload = await storyComponentsOf(join(FIXTURES, 'tabs.stories.ts'), 'Tabs');

    expect(payload).toMatchObject({ id: 'tabs', name: 'Tabs' });
    expect(payload?.storyComponents).toMatchInlineSnapshot(`
      {
        "[sbTooltip]": {
          "argTypes": {
            "sbTooltip": {
              "description": undefined,
              "name": "sbTooltip",
              "table": {
                "category": "inputs",
                "defaultValue": {
                  "summary": "",
                },
                "type": {
                  "summary": "string",
                },
              },
              "type": {
                "name": "string",
              },
            },
          },
        },
        "sb-button": {
          "argTypes": {
            "children": {
              "name": "children",
              "table": {
                "disable": true,
              },
            },
            "label": {
              "description": undefined,
              "name": "label",
              "table": {
                "category": "inputs",
                "defaultValue": {
                  "summary": "Click me",
                },
                "type": {
                  "summary": "string",
                },
              },
              "type": {
                "name": "string",
              },
            },
          },
          "description": "Renders with {@link IconButton} in prose.
      Use together with",
        },
        "sb-tab": {
          "argTypes": {
            "closed": {
              "action": "closed",
              "description": "Emits when the tab is closed.",
              "name": "closed",
              "table": {
                "category": "outputs",
                "defaultValue": {
                  "summary": undefined,
                },
                "type": {
                  "summary": "EventEmitter",
                },
              },
              "type": {
                "name": "function",
              },
            },
            "label": {
              "description": "The text on the tab.",
              "name": "label",
              "table": {
                "category": "inputs",
                "defaultValue": {
                  "summary": undefined,
                },
                "type": {
                  "summary": "string",
                },
              },
              "type": {
                "name": "string",
                "required": true,
              },
            },
          },
          "description": "One tab of a tab list.",
        },
        "sb-tabs": {
          "argTypes": {
            "variant": {
              "description": "How the tabs are drawn.",
              "name": "variant",
              "table": {
                "category": "inputs",
                "defaultValue": {
                  "summary": "line",
                },
                "type": {
                  "summary": "TabsVariant",
                },
              },
              "type": {
                "name": "enum",
                "value": [
                  "line",
                  "pill",
                ],
              },
            },
          },
          "description": "A list of tabs.",
        },
      }
    `);
  }, 30_000);

  it('answers the component of the meta for a story file without module metadata', async () => {
    const payload = await storyComponentsOf(join(FIXTURES, 'button.stories.ts'), 'Button');

    expect(Object.keys(payload?.storyComponents ?? {})).toEqual(['sb-button']);
    expect(payload?.storyComponents?.['sb-button'].description).toContain('Renders with');
  }, 30_000);

  // The native API replaces its program when a file is newer than the program, as a story file is
  // right after it is saved.
  it('answers the component of the meta and what the module metadata imports for a story file that was just saved', async () => {
    const scratch = await mkdtemp(join(tmpdir(), 'sb-story-components-'));
    scratchDirs.push(scratch);
    await cp(FIXTURES, scratch, { recursive: true });
    const storyPath = join(scratch, 'tabs.stories.ts');
    const saved = new Date(Date.now() + 5000);
    await utimes(storyPath, saved, saved);

    const payload = await storyComponentsOf(storyPath, 'Tabs');

    expect(Object.keys(payload?.storyComponents ?? {})).toEqual([
      'sb-tabs',
      'sb-tab',
      '[sbTooltip]',
      'sb-button',
    ]);
  }, 30_000);
});
