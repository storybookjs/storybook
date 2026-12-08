import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  type HoleRef,
  type PrintHole,
  type SnippetTemplate,
  type TemplateHole,
  UnprintableArgError,
  createHoleMarks,
  argChanges,
  fillTemplate,
  formatTemplate,
  isSnippetTemplate,
  prependToTemplate,
  sliceTemplate,
  stripHoles,
  withHoleSpace,
} from './snippetTemplate.ts';

type Place =
  | { kind: 'attr'; name: string }
  | { kind: 'attrs'; except: string[] }
  | { kind: 'text' }
  | { kind: 'value' };

const hole = (ref: HoleRef<Place>, text: string, space?: string): TemplateHole<Place> => ({
  ...ref,
  text,
  ...(space !== undefined && { space }),
});

// A test printer, not a renderer's: it prints a filled hole as `[place arg=value]`, so a test
// shows which hole the template asked for and with what value. A renderer prints real code.
const echo: PrintHole<Place> = (ref, value) =>
  `[${ref.kind} ${ref.spread ? '*' : ref.arg}=${JSON.stringify(value)}]`;

describe('fillTemplate', () => {
  const template: SnippetTemplate<Place> = [
    '<Button',
    hole({ kind: 'attr', name: 'label', arg: 'label' }, ' label="Go"'),
    hole({ kind: 'attrs', except: ['label'], spread: true }, ''),
    ' />',
  ];

  it('prints the text of a hole whose arg did not change', () => {
    expect(fillTemplate(template, { args: {} }, echo)).toBe('<Button label="Go" />');
  });

  it('asks the renderer for a changed or unset value only', () => {
    expect(fillTemplate(template, { args: { label: 'Stop' } }, echo)).toBe(
      '<Button[attr label="Stop"][attrs *={"label":"Stop"}] />'
    );
    expect(fillTemplate(template, { args: {}, unset: ['label'] }, echo)).toBe(
      '<Button[attr label=undefined] />'
    );
  });

  it('gives a spread hole every changed arg that is set', () => {
    expect(
      fillTemplate(template, { args: { label: 'Stop', size: 'lg', unset: undefined } }, echo)
    ).toBe('<Button[attr label="Stop"][attrs *={"label":"Stop","size":"lg"}] />');
    expect(fillTemplate(template, { args: { theme: 'light' } }, echo)).toBe(
      '<Button label="Go"[attrs *={"theme":"light"}] />'
    );
  });

  it('prints the space before a print, and leaves it out with an empty one', () => {
    const spaced = withHoleSpace<SnippetTemplate<Place>>(
      ['<Button ', hole({ kind: 'attr', name: 'label', arg: 'label' }, 'label="Go"'), ' />'],
      (hole) => hole.kind === 'attr'
    );
    const clear: PrintHole<Place> = () => '';
    expect(fillTemplate(spaced, { args: {}, unset: ['label'] }, clear)).toBe('<Button />');
    expect(fillTemplate(spaced, { args: { label: 'Hi' } }, echo)).toBe(
      '<Button [attr label="Hi"] />'
    );
    expect(fillTemplate(spaced, { args: {} }, clear)).toBe('<Button label="Go" />');
  });

  it('gives the renderer the place and arg, not the code', () => {
    const seen: unknown[] = [];
    fillTemplate(template, { args: { label: 'Stop' } }, (ref) => {
      seen.push(ref);
      return '';
    });
    expect(seen).toEqual([
      { kind: 'attr', name: 'label', arg: 'label' },
      { kind: 'attrs', except: ['label'], spread: true },
    ]);
  });

  it('passes on what the renderer cannot print', () => {
    const fail: PrintHole<Place> = (ref) => {
      throw new UnprintableArgError(ref.arg!);
    };
    expect(() => fillTemplate(template, { args: { label: 'Stop' } }, fail)).toThrow(
      new UnprintableArgError('label')
    );
  });
});

describe('argChanges', () => {
  it('holds the args that differ by value, and the args no longer set', () => {
    expect(
      argChanges({
        unmappedArgs: { label: 'Stop', items: [1], size: 'lg', theme: undefined },
        initialArgs: { label: 'Go', items: [1], theme: 'dark', icon: 'star' },
      })
    ).toEqual({ args: { label: 'Stop', size: 'lg' }, unset: ['theme', 'icon'] });
  });

  it('reads an arg written as undefined as unchanged once the args store drops it', () => {
    expect(
      argChanges({ unmappedArgs: { label: 'Hi' }, initialArgs: { label: 'Hi', size: undefined } })
    ).toEqual({ args: {}, unset: [] });
  });
});

describe('registerPrintHole', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('registers a printer that every copy of this module finds', async () => {
    vi.stubGlobal(Symbol.for('storybook/docs-tools/print-hole'), undefined);
    const printHole: PrintHole = () => 'printed';
    const registering = await import('./snippetTemplate.ts');
    vi.resetModules();
    const reading = await import('./snippetTemplate.ts');

    registering.registerPrintHole(printHole);

    expect(reading).not.toBe(registering);
    expect(reading.getPrintHole()).toBe(printHole);
  });
});

describe('stripHoles', () => {
  it('is the static snippet the template is written from', () => {
    const template = withHoleSpace<SnippetTemplate<Place>>(
      [
        '<Button\n  ',
        hole({ kind: 'attr', name: 'label', arg: 'label' }, 'label="Go"'),
        '\n  ',
        hole({ kind: 'attr', name: 'size', arg: 'size' }, 'size="lg"'),
        hole({ kind: 'attrs', except: [], spread: true }, '', ' '),
        '\n/>',
      ],
      () => true
    );
    expect(template[1]).toMatchObject({ text: '\n  label="Go"', space: '\n  ' });
    expect(stripHoles(template)).toBe('<Button\n  label="Go"\n  size="lg"\n/>');
  });
});

describe('withHoleSpace', () => {
  it('moves the whitespace before a hole it names into it', () => {
    const template: SnippetTemplate<Place> = [
      '<B ',
      hole({ kind: 'attr', name: 'a', arg: 'a' }, 'a'),
      '>\n  ',
      hole({ kind: 'text', arg: 'b' }, 'b'),
    ];
    expect(formatTemplate(withHoleSpace(template, (hole) => hole.kind === 'attr'))).toBe(
      '<B⟦attr a name="a" ~" "⟫ a⟧>\n  ⟦text b⟫b⟧'
    );
  });

  it('keeps the whitespace before a hole that prints no text', () => {
    const template: SnippetTemplate<Place> = [
      '<B ',
      hole({ kind: 'attrs', except: [], spread: true }, ''),
      '/>',
    ];
    expect(withHoleSpace(template, () => true)).toEqual(template);
  });
});

describe('prependToTemplate', () => {
  it('puts code before the template', () => {
    const value = hole({ kind: 'value', arg: 'a' }, '1');
    expect(prependToTemplate<Place>('import x;\n\n', ['a = ', value])).toEqual([
      'import x;\n\na = ',
      value,
    ]);
    expect(prependToTemplate<Place>('import x;\n\n', [value])).toEqual(['import x;\n\n', value]);
  });
});

describe('sliceTemplate', () => {
  const label = hole({ kind: 'attr', name: 'label', arg: 'label' }, ' label="Go"');
  const added = hole({ kind: 'attrs', except: ['label'], spread: true }, '');
  const template: SnippetTemplate<Place> = ['const Primary = () => <Button', label, added, ' />;'];
  const snippet = stripHoles(template);
  const start = snippet.indexOf('<Button');

  it('is the part of the template that prints a range of the snippet', () => {
    const sliced = sliceTemplate(template, start, snippet.length - 1);
    expect(sliced).toEqual(['<Button', label, added, ' />']);
    expect(stripHoles(sliced!)).toBe('<Button label="Go" />');
  });

  it('holds a hole that prints no text at either end of the range', () => {
    const end = snippet.indexOf(' />');
    expect(sliceTemplate(template, start, end)).toEqual(['<Button', label, added]);
    expect(sliceTemplate(template, end, snippet.length)).toEqual([added, ' />;']);
  });

  it('leaves out a hole that ends where the range starts', () => {
    expect(sliceTemplate(template, snippet.indexOf(' />'), snippet.length)).not.toContain(label);
  });

  it('is undefined for a range that cuts through a hole', () => {
    expect(sliceTemplate(template, snippet.indexOf('label'), snippet.length)).toBeUndefined();
    expect(sliceTemplate(template, 0, snippet.indexOf('="Go"'))).toBeUndefined();
  });
});

describe('isSnippetTemplate', () => {
  it('accepts segments and holes with one arg or a spread', () => {
    expect(
      isSnippetTemplate([
        'a',
        { kind: 'x', arg: 'a', text: '' },
        { kind: 'x', spread: true, text: '', space: ' ' },
      ])
    ).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isSnippetTemplate('a⟦x a⟫b⟧')).toBe(false);
    expect(isSnippetTemplate([{ kind: 'x', text: '' }])).toBe(false);
    expect(isSnippetTemplate([{ kind: 'x', arg: 'a', spread: true, text: '' }])).toBe(false);
    expect(isSnippetTemplate([{ arg: 'a', text: '' }])).toBe(false);
    expect(isSnippetTemplate([{ kind: 'x', arg: 'a', spread: 1, text: '' }])).toBe(false);
  });
});

describe('createHoleMarks', () => {
  it('turns marked code into a template', () => {
    const marks = createHoleMarks<Place>([]);
    const marked = `<B${marks.mark({ kind: 'attr', name: 'a', arg: 'a' }, ' a="1"')}${marks.mark({ kind: 'attrs', except: ['a'], spread: true }, '', ' ')} />`;
    expect(marks.toTemplate(marked)).toEqual([
      '<B',
      { kind: 'attr', name: 'a', arg: 'a', text: ' a="1"' },
      { kind: 'attrs', except: ['a'], spread: true, text: '', space: ' ' },
      ' />',
    ]);
  });

  it('marks with characters the sources do not hold', () => {
    const source = ' ⟦text⟧ a="1"';
    const marks = createHoleMarks<Place>([source]);
    const marked = `${source}${marks.mark({ kind: 'text', arg: 'a' }, '1')}`;
    expect(marks.toTemplate(marked)).toEqual([source, { kind: 'text', arg: 'a', text: '1' }]);
  });

  it('writes marks where the code must still parse', () => {
    const marks = createHoleMarks<Place>([], (mark) => `/*${mark}*/`);
    const marked = `f(${marks.mark({ kind: 'value', arg: 'a' }, '1')})`;
    expect(marked).toMatch(/^f\(\/\*.+\*\/1\/\*.\*\/\)$/);
    expect(marks.toTemplate(marked)).toEqual(['f(', { kind: 'value', arg: 'a', text: '1' }, ')']);
  });

  it('gives the code a marked print prints, also for a piece of it', () => {
    const marks = createHoleMarks<Place>([], (mark) => `/*${mark}*/`);
    const marked = `f(${marks.mark({ kind: 'value', arg: 'a' }, '1')}, 2)`;
    expect(marks.unmark(marked)).toBe('f(1, 2)');
    expect(marks.unmark(marked.slice(0, marked.indexOf('1') + 1))).toBe('f(1');
  });

  it('marks the same hole alike, and leaves an empty space out', () => {
    const marks = createHoleMarks<Place>([]);
    const ref = { kind: 'value' as const, arg: 'a' };
    expect(marks.mark({ ...ref }, '1', '')).toBe(marks.mark({ ...ref }, '1'));
    expect(marks.mark(ref, '1')).not.toBe(marks.mark({ ...ref, arg: 'b' }, '1'));
    expect(marks.toTemplate(marks.mark(ref, '1', ''))).toEqual([{ ...ref, text: '1' }]);
  });

  it('gives no template for marks that do not pair up', () => {
    const marks = createHoleMarks<Place>([]);
    const inner = marks.mark({ kind: 'text', arg: 'b' }, 'b');
    expect(marks.toTemplate(marks.mark({ kind: 'text', arg: 'a' }, `a${inner}`))).toBe(undefined);
    expect(marks.toTemplate(inner.slice(0, -1))).toBe(undefined);
  });
});
