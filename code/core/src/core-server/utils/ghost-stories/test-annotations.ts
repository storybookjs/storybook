import type { AfterEach } from 'storybook/internal/csf';
import { definePreviewAddon } from 'storybook/internal/csf';

const isEmptyRender = (element: Element) => {
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();

  const rendersContent =
    rect.width > 0 &&
    rect.height > 0 &&
    style.visibility !== 'hidden' &&
    Number(style.opacity) > 0 &&
    style.display !== 'none';

  return !rendersContent;
};

const afterEach: AfterEach = Object.assign(
  async ({ reporting, canvasElement, globals }: Parameters<AfterEach>[0]) => {
    try {
      // Render analysis runs during ghost stories and agent-mode vitest runs
      if (!globals.renderAnalysis?.enabled) {
        return;
      }

      const emptyRender = isEmptyRender(canvasElement.firstElementChild ?? canvasElement);

      if (emptyRender) {
        reporting.addReport({
          type: 'render-analysis',
          version: 1,
          result: {
            emptyRender,
          },
          status: 'warning',
        });
      }
    } catch {}
  },
  {
    [Symbol.for('storybook.internal.shouldRunAfterEach')]: ({
      globals,
    }: Parameters<AfterEach>[0]) => !!globals.renderAnalysis?.enabled,
  }
);

export default () => definePreviewAddon({ afterEach });
