// @vitest-environment happy-dom
import { useLayoutEffect } from 'react';

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { registerCodeDialect } from '../../../code-element/dialect.ts';
import { mergeServiceArgTypes as inferRows } from '../../../docs-tools/argTypes/docgenServiceArgTypes.ts';
import { forgetCaret, useCodeCaret, useElementControls } from './useElementControls.ts';
import type { useStoryCode } from './useStoryCode.ts';

registerCodeDialect({
  grammar: 'jsx',
  attribute: (name) => ({ prop: name }),
  printAttribute: (prop, value) => `${prop}={${JSON.stringify(value)}}`,
  printChildren: (value) => String(value),
});

const code = '<Card title={"One"}><Button size={"sm"}>Go</Button></Card>';
const inButton = code.indexOf('<Button') + 1;

const storyCodeOf = (typed?: string) => ({
  said: { storyId: 'card--default', code: typed },
  edited: typed !== undefined,
  components: undefined,
  update: vi.fn(),
  reset: vi.fn(),
  resetWith: () => () => {},
});
const story = { component: { name: 'Card', argTypes: {} }, inferRows };

// A page that shows the code of a story in `places` places, and its controls once.
const page = (
  storyId: string,
  places: Array<{ code?: string; narrow?: string }>,
  storyCode: ReturnType<typeof useStoryCode> = storyCodeOf(),
  controlled: typeof story & { parameters?: { __isArgsStory: boolean } } = story
) =>
  renderHook(
    ({ shown }) => ({
      carets: shown.map((place) => useCodeCaret(storyId, place.code, place.narrow)),
      controls: useElementControls(storyId, storyCode, controlled),
    }),
    { initialProps: { shown: places } }
  );
type Controlled = NonNullable<Parameters<typeof useElementControls>[2]>;
const withArgs = { ...story, parameters: { __isArgsStory: true } };
const named = async (rendered: ReturnType<typeof page>, name: string) =>
  waitFor(() => expect(rendered.result.current.controls).toMatchObject({ name }));
const elementOf = (rendered: ReturnType<typeof page>) => {
  const { controls } = rendered.result.current;
  if (!('name' in controls)) {
    throw new Error('The controls are of an element');
  }
  return controls;
};

describe('useElementControls', () => {
  it("is the story's args for code no place shows where it can be typed in", () => {
    const rendered = page('card--unshown', [{ code: undefined }]);
    expect(rendered.result.current.controls).toEqual({ off: false });
  });

  it("is the story's args for a story with args, until a caret is put in its code", async () => {
    const rendered = page('card--with-args', [{ code }], storyCodeOf(), withArgs);
    expect(rendered.result.current.controls).toEqual({ off: false });

    act(() => rendered.result.current.carets[0](code, inButton));
    await named(rendered, 'Button');

    act(() => forgetCaret('card--with-args'));
    expect(rendered.result.current.controls).toEqual({ off: false });
  });

  it('is of an element of a story with args once its code is typed in', async () => {
    const rendered = page('card--with-args-typed', [{ code }], storyCodeOf(code), withArgs);
    await named(rendered, 'Card');
  });

  it('draws no rows of the args first for a story without args', () => {
    const { result } = renderHook(() => {
      useCodeCaret('card--first-paint', code);
      return useElementControls('card--first-paint', storyCodeOf(), story);
    });
    // Its rows are those of an element from the first draw, or none yet.
    expect(
      'name' in result.current || ('loading' in result.current && result.current.loading)
    ).toBe(true);
  });

  it("is of the first element that is the story's component before a caret is anywhere", async () => {
    const rendered = page('card--first', [{ code }]);
    await named(rendered, 'Card');
    expect(elementOf(rendered).args).toEqual({ title: 'One' });
  });

  it('is of the element someone put the caret in', async () => {
    const rendered = page('card--caret', [{ code }]);
    await named(rendered, 'Card');

    act(() => rendered.result.current.carets[0](code, inButton));

    expect(elementOf(rendered)).toMatchObject({ name: 'Button', args: { size: 'sm' } });
  });

  it('reads what the editor holds, before it is the code of the story', async () => {
    const rendered = page('card--typing', [{ code }]);
    await named(rendered, 'Card');

    act(() => rendered.result.current.carets[0](code.replace('One', 'Two'), 2));

    expect(elementOf(rendered).args).toEqual({ title: 'Two' });
  });

  it('keeps the caret where it was put when the code changes by anything else than a key', async () => {
    const rendered = page('card--elsewhere', [{ code }]);
    await named(rendered, 'Card');
    act(() => rendered.result.current.carets[0](code, inButton));

    act(() => rendered.result.current.carets[0](code.replace('sm', 'lg'), undefined));

    expect(elementOf(rendered)).toMatchObject({ name: 'Button', args: { size: 'lg' } });
  });

  it('writes into the form of the code that the editor of a narrow place holds', async () => {
    const narrow = code.replace('><Button', '>\n  <Button');
    const storyCode = storyCodeOf();
    const rendered = page('card--narrow', [{ code, narrow }], storyCode);
    await named(rendered, 'Card');
    act(() => rendered.result.current.carets[0](narrow, undefined));

    act(() => elementOf(rendered).updateArgs({ title: 'Two' }));

    expect(storyCode.update).toHaveBeenCalledWith(narrow.replace('One', 'Two'));
  });

  it('hears what an editor holds when it says so before its place is there', async () => {
    const narrow = code.replace('><Button', '>\n  <Button');
    const storyCode = storyCodeOf();
    const rendered = renderHook(() => {
      const onCaret = useCodeCaret('card--mounted', code, narrow);
      // An editor that mounts in the same commit says what it holds in a layout effect.
      useLayoutEffect(() => onCaret(narrow, undefined), [onCaret]);
      return { carets: [onCaret], controls: useElementControls('card--mounted', storyCode, story) };
    });
    await named(rendered, 'Card');

    act(() => elementOf(rendered).updateArgs({ title: 'Two' }));

    expect(storyCode.update).toHaveBeenCalledWith(narrow.replace('One', 'Two'));
  });

  it("shows the story's own element at once while the names of the story files are asked for", async () => {
    const service = {
      queries: {
        storyComponents: { subscribe: () => () => {} },
        storyComponent: { subscribe: () => () => {} },
      },
    };
    const rendered = page('card--asked', [{ code }], storyCodeOf(), {
      ...story,
      components: service as never,
    } as Controlled);
    await named(rendered, 'Card');
    expect(Object.keys(elementOf(rendered).rows)).toContain('title');
  });

  it("filters the props of the story's own component only", async () => {
    const filtered = { ...story, parameters: { controls: { include: ['title'] } } };
    const rendered = renderHook(() => {
      const onCaret = useCodeCaret('card--include', code);
      return {
        carets: [onCaret],
        controls: useElementControls('card--include', storyCodeOf(), filtered),
      };
    });
    await named(rendered, 'Card');
    expect(Object.keys(elementOf(rendered).rows)).toEqual(['title']);

    act(() => rendered.result.current.carets[0](code, inButton));

    expect(Object.keys(elementOf(rendered).rows)).toContain('size');
  });

  it('has the props of the component the caret is in, by the key its name has now', async () => {
    type Listener = (result: { data?: unknown; isPending?: boolean }) => void;
    const names = new Set<Listener>();
    const keys = new Map<string, Listener>();
    const service = {
      queries: {
        storyComponents: {
          subscribe: (_: unknown, listener: Listener) => {
            names.add(listener);
            return () => names.delete(listener);
          },
        },
        storyComponent: {
          subscribe: ({ key }: { key: string }, listener: Listener) => {
            keys.set(key, listener);
            return () => keys.delete(key);
          },
        },
      },
    };
    const say = (components: Record<string, string>) =>
      act(() => names.forEach((listener) => listener({ data: { id: 'card', components } })));
    const rendered = renderHook(() => {
      const onCaret = useCodeCaret('card--other', code);
      return {
        carets: [onCaret],
        controls: useElementControls('card--other', storyCodeOf(), {
          ...story,
          components: service as never,
        }),
      };
    });
    await named(rendered, 'Card');
    // The names are asked for wherever the controls are of the code, before a caret is anywhere.
    expect(names.size).toBe(1);

    act(() => rendered.result.current.carets[0](code, inButton));
    say({ Card: 'card', Button: 'one' });
    act(() => keys.get('one')!({ data: { argTypes: { kind: { name: 'kind' } } } }));
    expect(Object.keys(elementOf(rendered).rows)).toContain('kind');

    // Text typed between its tags gives it children, and leaves it the same component.
    act(() => rendered.result.current.carets[0](code.replace('Go', 'Gone'), inButton));
    expect(Object.keys(elementOf(rendered).rows)).toContain('kind');

    say({ Card: 'card', Button: 'two' });
    expect([...keys.keys()]).toEqual(['two']);
    act(() => keys.get('two')!({ data: undefined, isPending: true }));
    expect(Object.keys(elementOf(rendered).rows)).toContain('kind');
    act(() => keys.get('two')!({ data: { argTypes: { tone: { name: 'tone' } } } }));
    expect(Object.keys(elementOf(rendered).rows)).toContain('tone');
  });

  it('keeps the rows of the element the caret left until the props of the next one are there', async () => {
    type Listener = (result: { data?: unknown; isPending?: boolean }) => void;
    let names: Listener | undefined;
    let props: Listener | undefined;
    const service = {
      queries: {
        storyComponents: {
          subscribe: (_: unknown, listener: Listener) => ((names = listener), () => {}),
        },
        storyComponent: {
          subscribe: (_: unknown, listener: Listener) => ((props = listener), () => {}),
        },
      },
    };
    const rendered = renderHook(() => {
      const onCaret = useCodeCaret('card--walk', code);
      return {
        carets: [onCaret],
        controls: useElementControls('card--walk', storyCodeOf(), {
          ...story,
          components: service as never,
        }),
      };
    });
    await named(rendered, 'Card');

    act(() => rendered.result.current.carets[0](code, inButton));
    expect(elementOf(rendered).name).toBe('Card');
    act(() => names!({ data: { id: 'card', components: { Card: 'card', Button: 'button' } } }));
    expect(elementOf(rendered).name).toBe('Card');

    act(() => props!({ data: { argTypes: { kind: { name: 'kind' } } } }));
    expect(elementOf(rendered)).toMatchObject({ name: 'Button' });
    expect(Object.keys(elementOf(rendered).rows)).toContain('kind');
  });

  it("has all the props of a story's first element from its first rows, where the meta names no component", async () => {
    type Listener = (result: { data?: unknown; isPending: boolean }) => void;
    let props: Listener | undefined;
    const service = {
      queries: {
        storyComponents: {
          subscribe: (_: unknown, listener: Listener) => {
            listener({ data: { components: { Slider: 'slider' } }, isPending: false });
            return () => {};
          },
        },
        storyComponent: {
          subscribe: (_: unknown, listener: Listener) => ((props = listener), () => {}),
        },
      },
    };
    const slider = '<Slider type="single" max={10} />';
    const shown: unknown[] = [];
    const rendered = renderHook(() => {
      useCodeCaret('slider--demo', slider);
      const controls = useElementControls('slider--demo', storyCodeOf(), {
        inferRows,
        code: slider,
        components: service as never,
      });
      shown.push(controls);
      return controls;
    });
    await waitFor(() => expect(props).toBeDefined());
    act(() =>
      props!({
        data: {
          argTypes: {
            type: { name: 'type', options: ['single', 'multiple'] },
            max: { name: 'max', type: { name: 'number' } },
            step: { name: 'step', type: { name: 'number' } },
          },
        },
        isPending: false,
      })
    );
    await waitFor(() => expect(rendered.result.current).toMatchObject({ name: 'Slider' }));
    const { rows } = rendered.result.current as { rows: Record<string, { control?: unknown }> };
    expect(Object.keys(rows)).toEqual(expect.arrayContaining(['type', 'max', 'step']));
    expect(rows.type.control).toMatchObject({ type: 'radio' });
    // No rows of its tag alone came before them.
    const drawn = shown.filter(
      (controls) => controls && typeof controls === 'object' && 'name' in controls
    );
    expect(drawn.every((controls) => 'step' in (controls as { rows: object }).rows)).toBe(true);
  });

  it('keeps the rows of the code that last read whole while a quote is open, key by key', async () => {
    const button = '<Button size={"sm"}>Go</Button>';
    const rendered = page('button--typed', [{ code: button }], storyCodeOf(), {
      ...story,
      component: { name: 'Button', argTypes: {} },
    });
    await named(rendered, 'Button');
    const typed = ' label="hi"';
    let whole = Object.keys(elementOf(rendered).rows);
    for (let length = 1; length <= typed.length; length++) {
      const text = button.slice(0, 7) + typed.slice(0, length) + button.slice(7);
      act(() => rendered.result.current.carets[0](text, 7 + length));
      const { rows, args } = elementOf(rendered);
      // No row says markup that an open quote swallowed.
      expect(
        Object.values(args).filter((value) => /[<>"]/.test(String(value))),
        text
      ).toStrictEqual([]);
      if (/="[^"]*$/.test(typed.slice(0, length))) {
        expect(Object.keys(rows), text).toStrictEqual(whole);
      } else {
        whole = Object.keys(rows);
      }
    }
    expect(elementOf(rendered).args).toMatchObject({ label: 'hi', size: 'sm' });
  });

  it('writes nothing from the controls of code that does not read whole when it is first read', async () => {
    const half = '<Button label=" size={"sm"}>Go</Button>';
    const storyCode = storyCodeOf(half);
    const rendered = page('button--half', [{ code: half }], storyCode, {
      ...story,
      component: { name: 'Button', argTypes: {} },
    });
    await named(rendered, 'Button');
    act(() => elementOf(rendered).updateArgs({ size: 'lg' }));
    expect(storyCode.update).not.toHaveBeenCalled();
  });

  it('keeps no rows of the story it was of before', async () => {
    const service = {
      queries: {
        storyComponents: {
          // The files name no component: an element's rows are what its tag writes.
          subscribe: (
            _: unknown,
            listener: (state: { data: unknown; isPending: boolean }) => void
          ) => {
            listener({ data: { components: {} }, isPending: false });
            return () => {};
          },
        },
        storyComponent: { subscribe: () => () => {} },
      },
    };
    const rendered = renderHook(
      ({ storyId, controlled }) => {
        useCodeCaret(storyId, controlled.code ?? code);
        return useElementControls(storyId, storyCodeOf(), controlled);
      },
      {
        initialProps: {
          storyId: 'card--args',
          controlled: { ...withArgs, components: service as never } as Controlled,
        },
      }
    );
    expect(rendered.result.current).toEqual({ off: false });

    // A story without args: its rows are its element's, or none yet, never the other story's.
    rendered.rerender({ storyId: 'card--element', controlled: { ...story, code } });
    const first = rendered.result.current;
    expect('name' in first || ('loading' in first && first.loading)).toBe(true);
    await waitFor(() => expect(rendered.result.current).toMatchObject({ name: 'Card' }));

    // Another story, whose first element is not its component: the names of the components are
    // asked for only once a caret is in the code, so nothing is read and nothing is held.
    rendered.rerender({
      storyId: 'date-picker--demo',
      controlled: {
        ...story,
        component: { name: 'DatePicker', argTypes: {} },
        code: '<Popover open={true} />',
        components: service as never,
      },
    });
    await waitFor(() => expect(rendered.result.current).toMatchObject({ name: 'Popover' }));
  });

  it('has the tag props of a component whose names a server answered without', async () => {
    type Listener = (result: { data?: unknown; isPending: boolean }) => void;
    const service = {
      queries: {
        storyComponents: {
          subscribe: (_: unknown, listener: Listener) => {
            listener({ data: undefined, isPending: false });
            return () => {};
          },
        },
        storyComponent: { subscribe: () => () => {} },
      },
    };
    const rendered = renderHook(() => {
      const onCaret = useCodeCaret('card--unnamed', code);
      return {
        carets: [onCaret],
        controls: useElementControls('card--unnamed', storyCodeOf(), {
          ...story,
          components: service as never,
        }),
      };
    });
    await named(rendered, 'Card');

    act(() => rendered.result.current.carets[0](code, inButton));
    await named(rendered, 'Button');
  });

  it('draws no rows of the args of a story without args whose code comes after its first draw', async () => {
    const rendered = renderHook(
      ({ storyCode }) =>
        useElementControls('card--code-later', storyCodeOf(), { ...story, code: storyCode }),
      { initialProps: { storyCode: undefined as string | undefined } }
    );
    expect(rendered.result.current).toEqual({ off: false });

    rendered.rerender({ storyCode: code });
    const shown = rendered.result.current;
    expect('name' in shown || ('loading' in shown && shown.loading)).toBe(true);
    await waitFor(() => expect(rendered.result.current).toMatchObject({ name: 'Card' }));
  });

  it('shows what a control wrote at once, and writes the next one into that', async () => {
    const storyCode = storyCodeOf();
    const rendered = page('card--twice', [{ code }], storyCode);
    await named(rendered, 'Card');

    act(() => elementOf(rendered).updateArgs({ title: 'Two' }));
    expect(elementOf(rendered).args).toEqual({ title: 'Two' });
    act(() => elementOf(rendered).updateArgs({ wide: true }));

    expect(storyCode.update).toHaveBeenLastCalledWith(
      '<Card title={"Two"} wide={true}><Button size={"sm"}>Go</Button></Card>'
    );
  });

  it('follows the editor someone last put the caret in, where two places show the code', async () => {
    const rendered = page('card--two', [{ code }, { code }]);
    await named(rendered, 'Card');
    act(() => rendered.result.current.carets[0](code, inButton));
    await named(rendered, 'Button');

    // The other editor follows a change of the code, with nobody's caret in it.
    act(() => rendered.result.current.carets[1](code, undefined));
    expect(elementOf(rendered).name).toBe('Button');

    act(() => rendered.result.current.carets[1](code, 2));
    expect(elementOf(rendered).name).toBe('Card');
  });

  it('forgets a caret with the place it was put in', async () => {
    const rendered = page('card--gone', [{ code }, { code }]);
    await named(rendered, 'Card');
    act(() => rendered.result.current.carets[1](code, inButton));
    await named(rendered, 'Button');

    rendered.rerender({ shown: [{ code }, { code: undefined }] });

    await named(rendered, 'Card');
  });

  it('hears no caret of a place whose code cannot be typed in', async () => {
    const rendered = page('card--read-only', [{ code }, { code: undefined }]);
    await named(rendered, 'Card');

    act(() => rendered.result.current.carets[1](code, inButton));

    expect(elementOf(rendered).name).toBe('Card');
  });

  it('is of an element of typed code that no place shows', async () => {
    const rendered = page('card--typed', [], storyCodeOf('<Card title={"Typed"} />'));
    await named(rendered, 'Card');
    expect(elementOf(rendered).args).toEqual({ title: 'Typed' });
  });

  it('reads nothing of a story whose controls are not shown', () => {
    const { result } = renderHook(() =>
      useElementControls('card--off', storyCodeOf(`'text'`), undefined)
    );
    expect(result.current).toEqual({ off: false });
  });
});
