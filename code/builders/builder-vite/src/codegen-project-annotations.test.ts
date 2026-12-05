import { createServer } from 'vite';
import { describe, expect, it, vi } from 'vitest';

import { isCsfFactoryPreview, loadConfig } from 'storybook/internal/csf-tools';

import { resolve } from 'pathe';

import { generateProjectAnnotationsCodeFromPreviews } from './codegen-project-annotations.ts';

async function loadProjectAnnotations(previewModule: string) {
  vi.stubGlobal('globalProjectAnnotations', undefined);
  const modules: Record<string, string> = {
    'virtual:project-annotations': generateProjectAnnotationsCodeFromPreviews({
      previewAnnotations: [{ absolute: '', bare: 'virtual:app-preview' }],
      projectRoot: import.meta.dirname,
      frameworkName: 'react-vite',
      isCsf4: isCsfFactoryPreview(loadConfig(previewModule, 'preview.ts').parse()),
    }),
    'virtual:app-preview': previewModule,
    'virtual:shared-preview': `
      import { definePreview } from 'storybook/internal/csf';
      export default definePreview({ initialGlobals: { backgrounds: { value: 'red' } } });
    `,
  };
  const server = await createServer({
    configFile: false,
    root: import.meta.dirname,
    logLevel: 'silent',
    appType: 'custom',
    resolve: {
      conditions: ['code'],
      alias: {
        'storybook/internal/csf': resolve(import.meta.dirname, '../../../core/src/csf/index.ts'),
        'storybook/preview-api': resolve(
          import.meta.dirname,
          '../../../core/src/preview-api/index.ts'
        ),
      },
    },
    ssr: { resolve: { conditions: ['code'] } },
    server: { middlewareMode: true, ws: false },
    plugins: [
      {
        name: 'test:project-annotations',
        resolveId(id) {
          if (id in modules) {
            return `\0${id}`;
          }
        },
        load(id) {
          return modules[id.slice(1)];
        },
      },
    ],
  });
  try {
    const { getProjectAnnotations } = await server.ssrLoadModule('virtual:project-annotations');
    return getProjectAnnotations;
  } finally {
    await server.close();
  }
}

describe('generateProjectAnnotationsCodeFromPreviews', () => {
  it('uses a re-exported definePreview result as project annotations', async () => {
    const getProjectAnnotations = await loadProjectAnnotations(
      "export { default } from 'virtual:shared-preview';"
    );

    expect(getProjectAnnotations().initialGlobals).toMatchObject({
      backgrounds: { value: 'red' },
    });
    expect(
      getProjectAnnotations([
        {
          default: {
            _tag: 'Preview',
            composed: { initialGlobals: { backgrounds: { value: 'blue' } } },
          },
        },
      ]).initialGlobals
    ).toEqual({ backgrounds: { value: 'blue' } });
  });

  it('composes a legacy preview module', async () => {
    const getProjectAnnotations = await loadProjectAnnotations(
      "export const initialGlobals = { backgrounds: { value: 'blue' } };"
    );

    expect(getProjectAnnotations().initialGlobals).toEqual({ backgrounds: { value: 'blue' } });
  });
});
