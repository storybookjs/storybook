import type { EnvironmentModuleNode, HotUpdateOptions, Rollup } from 'vite';
import { describe, expect, it, vi } from 'vitest';

import { stripPreviewHMRBoundary } from './strip-preview-hmr-boundaries.ts';

const refreshFooter = [
  'import.meta.hot.accept((nextExports) => {',
  '  const message = RefreshRuntime.validateRefreshBoundaryAndEnqueueUpdate(id, currentExports, nextExports);',
  '  if (message) import.meta.hot.invalidate(message);',
  '});',
].join('\n');
const strippedFooter = refreshFooter.replace(
  'import.meta.hot.accept',
  '(function hmrBoundaryNoop(){})'
);

const node = (id: string, importers: EnvironmentModuleNode[] = []) =>
  ({ id, importers: new Set(importers) }) as unknown as EnvironmentModuleNode;

const createGraph = () => {
  const projectAnnotations = node('\0virtual:/@storybook/builder-vite/project-annotations.js');
  const preview = node('/project/.storybook/preview.ts', [projectAnnotations]);
  const decoratorsIndex = node('/project/src/decorators/index.ts', [preview]);
  const decorator = node('/project/src/decorators/ThemeDecorator.tsx', [decoratorsIndex]);
  const story = node('/project/src/Button.stories.tsx');
  const button = node('/project/src/Button.tsx', [story]);
  return { preview, decorator, button };
};

const setup = (modules: EnvironmentModuleNode[]) => {
  const plugin = stripPreviewHMRBoundary();
  const send = vi.fn();
  const environment = {
    mode: 'dev',
    moduleGraph: { getModuleById: (id: string) => modules.find((mod) => mod.id === id) },
    hot: { send },
  };
  const transform = (code: string, id: string) =>
    plugin.transform.handler.call(
      { environment } as unknown as Rollup.TransformPluginContext,
      code,
      id
    );
  const hotUpdate = (mod: EnvironmentModuleNode) =>
    plugin.hotUpdate.call(
      { environment } as never,
      {
        modules: [mod],
      } as unknown as HotUpdateOptions
    );
  return { transform, hotUpdate, send };
};

describe('stripPreviewHMRBoundary', () => {
  it('strips the Fast Refresh boundary of a decorator that a preview file imports transitively', () => {
    const { decorator } = createGraph();
    const { transform } = setup([decorator]);

    const result = transform(`export default ThemeDecorator;\n${refreshFooter}`, decorator.id!);

    expect(result?.code).toBe(`export default ThemeDecorator;\n${strippedFooter}`);
    expect(result?.map).toEqual(expect.any(String));
  });

  it('strips the Fast Refresh boundary of the preview file itself', () => {
    const { preview } = createGraph();
    const { transform } = setup([preview]);

    expect(transform(refreshFooter, preview.id!)?.code).toBe(strippedFooter);
  });

  it('keeps the Fast Refresh boundary of a component that only stories import', () => {
    const { button } = createGraph();
    const { transform } = setup([button]);

    expect(transform(refreshFooter, button.id!)).toBeUndefined();
  });

  it('keeps an HMR accept call that is not the Fast Refresh boundary', () => {
    const { decorator } = createGraph();
    const { transform } = setup([decorator]);
    const ownAccept = 'import.meta.hot.accept("./theme.ts", () => {});';

    expect(transform(`${ownAccept}\n${refreshFooter}`, decorator.id!)?.code).toBe(
      `${ownAccept}\n${strippedFooter}`
    );
  });

  it('reloads the page when a preview dependency was served with its boundary', () => {
    const { decorator } = createGraph();
    const { transform, hotUpdate, send } = setup([]);
    transform(refreshFooter, decorator.id!);

    expect(hotUpdate(decorator)).toEqual([]);
    expect(send).toHaveBeenCalledWith({ type: 'full-reload' });
  });

  it('lets Vite handle the update of a stripped preview dependency', () => {
    const { decorator } = createGraph();
    const { transform, hotUpdate, send } = setup([decorator]);
    transform(refreshFooter, decorator.id!);

    expect(hotUpdate(decorator)).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });
});
