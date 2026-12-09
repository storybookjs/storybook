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

it("never shows another directive's attributes on the story's own element while the names come", async () => {
  type Listener = (result: { data?: unknown; isPending: boolean }) => void;
  let names: Listener | undefined;
  const service = {
    queries: {
      storyComponents: {
        subscribe: (_: unknown, listener: Listener) => ((names = listener), () => {}),
      },
      storyComponent: { subscribe: () => () => {} },
    },
  };
  const code = '<button Tooltip="Hi" Button variant="outline">Go</button>';
  const shown: string[][] = [];
  const rendered = renderHook(() => {
    useCodeCaret('tooltip--simple', code);
    const controls = useElementControls(
      'tooltip--simple',
      {
        said: { storyId: 'tooltip--simple' },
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
  await waitFor(() => expect(names).toBeDefined());
  act(() =>
    names!({ data: { components: { Tooltip: 'tooltip', Button: 'button' } }, isPending: false })
  );

  await waitFor(() => expect(rendered.result.current).toMatchObject({ name: 'button' }));
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.every((rows) => !rows.includes('variant') && !rows.includes('Button'))).toBe(true);
});
