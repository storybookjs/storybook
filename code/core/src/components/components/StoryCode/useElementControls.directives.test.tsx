// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { registerCodeDialect } from '../../../code-element/dialect.ts';
import { mergeServiceArgTypes as inferRows } from '../../../docs-tools/argTypes/docgenServiceArgTypes.ts';
import { useCodeCaret, useElementControls } from './useElementControls.ts';

// As Angular calls a directive by an attribute its selector names, so that a tag draws two.
registerCodeDialect({
  grammar: 'html',
  components: true,
  attribute: (name) => ({ prop: name }),
  printAttribute: (prop, value) => `${prop}="${String(value)}"`,
  printChildren: String,
  draws: (element, name) => Object.hasOwn(element.props, name),
});

type Listener = (result: { data?: unknown; isPending: boolean }) => void;
const answer = { data: { components: { Tooltip: 'tooltip', Button: 'button' } } };
const code = '<button Tooltip="Hi" Button variant="outline">Go</button>';

// The controls of a story of the tooltip, each set of rows it shows, and how the names are answered.
const tooltip = (storyId: string, typed?: string) => {
  let names: Listener | undefined;
  const service = {
    queries: {
      storyComponents: {
        subscribe: (_: unknown, listener: Listener) => ((names = listener), () => {}),
      },
      storyComponent: { subscribe: () => () => {} },
    },
  };
  const shown: string[][] = [];
  const rendered = renderHook(() => {
    useCodeCaret(storyId, code);
    const controls = useElementControls(
      storyId,
      {
        said: { storyId, code: typed },
        edited: false,
        components: undefined,
        update: vi.fn(),
        reset: vi.fn(),
        resetWith: () => () => {},
      },
      {
        inferRows,
        code,
        components: service as never,
        component: { name: 'Tooltip', argTypes: { Tooltip: { name: 'Tooltip' } } },
      }
    );
    if ('rows' in controls) {
      shown.push(Object.keys(controls.rows));
    }
    return controls;
  });
  const answered = async (isPending: boolean) => {
    await waitFor(() => expect(names).toBeDefined());
    act(() => names!({ ...answer, isPending }));
  };
  return { rendered, shown, answered };
};
const onlyTooltips = (shown: string[][]) =>
  shown.length > 0 && shown.every((rows) => !rows.includes('variant') && !rows.includes('Button'));

it("never shows another directive's attributes on the story's own element while the names come", async () => {
  const { rendered, shown, answered } = tooltip('tooltip--simple');
  await answered(false);

  await waitFor(() => expect(rendered.result.current).toMatchObject({ name: 'button' }));
  expect(onlyTooltips(shown)).toBe(true);
});

it('shows the rows at once with names answered before, while they are asked again', async () => {
  const { rendered, shown, answered } = tooltip('tooltip--again');
  await answered(true);

  await waitFor(() => expect(rendered.result.current).toMatchObject({ name: 'button' }));
  expect(onlyTooltips(shown)).toBe(true);
});

it('waits for the names also for typed code that does not read whole', async () => {
  const half = '<button Tooltip="Hi" Button variant="outline" title="x>Go</button>';
  const { rendered, shown, answered } = tooltip('tooltip--half', half);
  await waitFor(() => expect(rendered.result.current).toMatchObject({ loading: true }));
  await answered(false);

  expect(shown.every((rows) => !rows.includes('variant'))).toBe(true);
});
