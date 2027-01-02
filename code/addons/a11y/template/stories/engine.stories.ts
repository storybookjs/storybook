import { defineA11yEngine } from '@storybook/addon-a11y';

const markerEngine = defineA11yEngine({
  name: 'marker-engine',
  version: '1.0.0',
  run: async ({ context }) => {
    const root = context.include instanceof Element ? context.include : document.body;
    const marked = [...root.querySelectorAll('[data-engine-violation]')];
    return {
      violations: marked.length
        ? [
            {
              id: 'marker-rule',
              help: 'Elements must not carry data-engine-violation',
              helpUrl: 'https://storybook.js.org/docs/writing-tests/accessibility-testing',
              nodes: marked.map((el) => ({ target: [`#${el.id}`], html: el.outerHTML })),
            },
          ]
        : [],
      incomplete: [],
      passes: [],
    };
  },
});

export default {
  component: globalThis.__TEMPLATE_COMPONENTS__.Html,
  parameters: {
    chromatic: { disableSnapshot: true },
    a11y: { engine: markerEngine },
  },
};

export const EmptyButtonPassesWithoutAxe = {
  args: { content: '<button></button>' },
  parameters: { a11y: { test: 'error' } },
};

export const ReportsViolations = {
  args: { content: '<p id="marked" data-engine-violation>Marked paragraph</p>' },
  parameters: { a11y: { test: 'todo' } },
};
