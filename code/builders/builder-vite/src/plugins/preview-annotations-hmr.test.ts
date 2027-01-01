import type { EnvironmentModuleNode, HotUpdateOptions } from 'vite';
import { describe, expect, it } from 'vitest';

import { findPreviewAnnotationModules, previewAnnotationsHMR } from './preview-annotations-hmr.ts';

type TestNode = EnvironmentModuleNode & {
  importers: Set<EnvironmentModuleNode>;
  acceptedHmrDeps: Set<EnvironmentModuleNode>;
};

// Vite's url is the id relative to the root for project files
const node = (id: string, url = id.replace(/^\/project/, '')) =>
  ({ id, url, importers: new Set(), acceptedHmrDeps: new Set() }) as unknown as TestNode;

/** Records that `importer` imports `mod`, and optionally accepts its updates. */
const link = (importer: TestNode, mod: TestNode, { accepts = false } = {}) => {
  mod.importers.add(importer);
  if (accepts) {
    importer.acceptedHmrDeps.add(mod);
  }
};

const createGraph = () => {
  const projectAnnotations = node(
    '\0virtual:/@storybook/builder-vite/project-annotations.js',
    '/@id/__x00__virtual:/@storybook/builder-vite/project-annotations.js'
  );
  const addonAnnotations = node('/project/node_modules/addon/preview.js');
  const preview = node('/project/.storybook/preview.ts');
  const decoratorsIndex = node('/project/src/decorators/index.ts');
  const decorator = node('/project/src/decorators/ThemeDecorator.tsx');
  const theme = node('/project/src/theme.ts');
  const story = node('/project/src/Button.stories.tsx');
  const button = node('/project/src/Button.tsx');

  link(projectAnnotations, addonAnnotations, { accepts: true });
  link(projectAnnotations, preview, { accepts: true });
  link(preview, decoratorsIndex);
  link(decoratorsIndex, decorator);
  link(decorator, theme);
  link(story, button);
  return { projectAnnotations, addonAnnotations, preview, decorator, theme, story, button };
};

const hotUpdate = (modules: EnvironmentModuleNode[]) =>
  previewAnnotationsHMR().hotUpdate.call({} as never, { modules } as unknown as HotUpdateOptions);

describe('previewAnnotationsHMR', () => {
  it('adds the preview file to the update of a decorator that it imports transitively', () => {
    const { decorator, preview } = createGraph();

    expect(hotUpdate([decorator])).toEqual([decorator, preview]);
  });

  it('adds the preview file to the update of a helper that a decorator imports', () => {
    const { theme, preview } = createGraph();

    expect(hotUpdate([theme])).toEqual([theme, preview]);
  });

  it('leaves the update of a component used only by stories unchanged', () => {
    const { button } = createGraph();

    expect(hotUpdate([button])).toBeUndefined();
  });

  it('walks every changed module', () => {
    const { button, theme, preview } = createGraph();

    expect(hotUpdate([button, theme])).toEqual([button, theme, preview]);
  });

  it('leaves the update of a stylesheet that the preview file imports unchanged', () => {
    const { preview } = createGraph();
    const css = node('/project/src/index.css');
    link(preview, css);

    expect(hotUpdate([css])).toBeUndefined();
  });

  it('does not walk through a stylesheet that depends on a component used only by stories', () => {
    // Tailwind v4 adds every scanned source file as a dependency of its stylesheet
    const { preview, button } = createGraph();
    const css = node('/project/src/index.css');
    link(preview, css);
    link(css, button);

    expect(hotUpdate([button])).toBeUndefined();
  });

  it('leaves the update of the preview file itself unchanged', () => {
    const { preview } = createGraph();

    expect(hotUpdate([preview])).toBeUndefined();
  });

  it('adds every preview annotation module that imports the changed module', () => {
    const { addonAnnotations, preview, theme } = createGraph();
    link(addonAnnotations, theme);

    expect(hotUpdate([theme])).toEqual([theme, addonAnnotations, preview]);
  });

  it('adds each preview annotation module once when several changed modules reach it', () => {
    const { decorator, theme, preview } = createGraph();

    expect(hotUpdate([decorator, theme])).toEqual([decorator, theme, preview]);
  });
});

describe('findPreviewAnnotationModules', () => {
  it('ignores a module that the project annotations module imports but does not accept', () => {
    const { projectAnnotations, theme } = createGraph();
    const unaccepted = node('/project/.storybook/unaccepted.ts');
    link(projectAnnotations, unaccepted);
    link(unaccepted, theme);

    expect([...findPreviewAnnotationModules(theme)].map((mod) => mod.id)).toEqual([
      '/project/.storybook/preview.ts',
    ]);
  });

  it('ends the walk on an importer cycle that does not reach the preview', () => {
    const { story } = createGraph();
    const a = node('/project/src/a.ts');
    const b = node('/project/src/b.ts');
    link(story, a);
    link(a, b);
    link(b, a);

    expect(findPreviewAnnotationModules(b).size).toBe(0);
    expect(hotUpdate([b])).toBeUndefined();
  });

  it('finds the preview file through an importer cycle', () => {
    const { decorator, preview } = createGraph();
    const helper = node('/project/src/decorators/helper.ts');
    link(decorator, helper);
    link(helper, decorator);

    expect([...findPreviewAnnotationModules(helper)]).toEqual([preview]);
  });
});
