import { describe, expect, it } from 'vitest';

import type { SnippetTemplate } from '../../docs-tools/snippetTemplate.ts';
import { formattedTemplate } from './formattedTemplate.ts';

const label = { kind: 'attr', arg: 'label' };
const attrs = { kind: 'attrs', spread: true as const };

describe('formattedTemplate', () => {
  it('keeps each hole around its code, with the whitespace before it as its space', () => {
    const template: SnippetTemplate = [
      '<Button',
      { ...label, text: " label='Go'", space: ' ' },
      { ...attrs, text: '', space: ' ' },
      ' />',
    ];

    expect(formattedTemplate(template, '<Button\n  label="Go"\n/>')).toEqual([
      '<Button',
      { ...label, text: '\n  label="Go"', space: '\n  ' },
      { ...attrs, text: '', space: '\n  ' },
      '\n/>',
    ]);
  });

  it('starts a line of its own for a hole that prints nothing yet where the formatter broke the line', () => {
    const size = { kind: 'prop', arg: 'size', text: '', space: ' ' };
    const template: SnippetTemplate = ['<x', size, ' [label]="a" (click)="b()" />'];

    expect(formattedTemplate(template, '<x\n  [label]="a"\n  (click)="b()"\n/>')).toEqual([
      '<x',
      { ...size, space: '\n  ' },
      '\n  [label]="a"\n  (click)="b()"\n/>',
    ]);
    expect(formattedTemplate(template, '<x [label]="a" (click)="b()" />')).toEqual(template);
  });

  it('puts each arg of a spread hole that prints nothing yet on a line of its own', () => {
    const spread = { ...attrs, text: '', space: ' ', separator: ' ' };
    const template: SnippetTemplate = ['<Button', { ...label, text: ' label="Go"' }, spread, ' />'];

    expect(formattedTemplate(template, '<Button\n  label="Go"\n/>')).toEqual([
      '<Button\n  ',
      { ...label, text: 'label="Go"' },
      { ...spread, space: '\n  ', separator: '\n  ' },
      '\n/>',
    ]);
  });

  it('keeps a hole whose code the formatter wrote over several lines', () => {
    const template: SnippetTemplate = [
      '<Card ',
      { kind: 'attr', arg: 'style', text: 'style={{ color: "red", padding: 4 }}' },
      ' />',
    ];

    expect(
      formattedTemplate(template, '<Card\n  style={{\n    color: "red",\n    padding: 4,\n  }}\n/>')
    ).toEqual([
      '<Card\n  ',
      { kind: 'attr', arg: 'style', text: 'style={{\n    color: "red",\n    padding: 4,\n  }}' },
      '\n/>',
    ]);
  });

  it('keeps no hole whose first or last character the formatter took out', () => {
    const template: SnippetTemplate = [
      '<Button onClick={',
      { kind: 'value', arg: 'onClick', text: '(fn)' },
      '} />',
    ];

    expect(formattedTemplate(template, '<Button onClick={fn} />')).toBeUndefined();
  });

  it('keeps no hole that is only whitespace', () => {
    expect(
      formattedTemplate(['<b>', { kind: 'text', arg: 'children', text: ' ' }, '</b>'], '<b> </b>')
    ).toBeUndefined();
  });
});
