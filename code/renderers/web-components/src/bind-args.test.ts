/** @vitest-environment happy-dom */
import type { Args } from 'storybook/internal/types';

import { describe, expect, it, vi } from 'vitest';

import { bindArgs } from './bind-args.ts';
import { slottedHtml } from './snippet-values.ts';

const X_DEMO_TAG = 'x-demo';

class XDemo extends HTMLElement {
  static observedAttributes = [
    'label',
    'count',
    'is-open',
    'disabled',
    'has-slot',
    'open',
    'value',
    'name',
  ];

  defaultValue = '';

  items: string[] = [];

  /** A plain setter that stringifies its value; Lit would remove the attribute for `null`. */
  get name(): string | null {
    return this.getAttribute('name');
  }

  set name(value: unknown) {
    this.setAttribute('name', String(value));
  }

  open = true;

  text = 'initial';

  value = '';
}

if (!customElements.get(X_DEMO_TAG)) {
  customElements.define(X_DEMO_TAG, XDemo);
}

type BindArgsCase = {
  name: string;
  args: Args;
  expected: string;
  expectedRules?: string[];
  expectedProperties?: Record<string, unknown>;
};

describe('bindArgs', () => {
  it.each<BindArgsCase>([
    {
      name: 'sets observed string and number attributes',
      args: { label: 'Demo', count: 3 },
      expected: '<x-demo label="Demo" count="3"></x-demo>',
    },
    {
      name: 'sets true observed attributes and skips false ones',
      args: { 'is-open': true, disabled: false },
      expected: '<x-demo is-open=""></x-demo>',
    },
    {
      name: 'leaves undefined, null and empty observed attributes unset',
      args: { label: undefined, count: null, 'is-open': '' },
      expected: '<x-demo></x-demo>',
    },
    {
      name: 'assigns object-valued observed keys as properties',
      args: { label: { text: 'Demo' } },
      expected: '<x-demo></x-demo>',
      expectedProperties: { label: { text: 'Demo' } },
    },
    {
      name: 'assigns property-only keys as properties',
      args: { items: ['a', 'b'] },
      expected: '<x-demo></x-demo>',
      expectedProperties: { items: ['a', 'b'] },
    },
    {
      name: 'assigns false to a boolean property that is also observed',
      args: { open: false },
      expected: '<x-demo></x-demo>',
      expectedProperties: { open: false },
    },
    {
      name: 'leaves undefined declared properties unset and assigns null and empty strings',
      args: { name: undefined, items: null, text: '' },
      expected: '<x-demo></x-demo>',
      expectedProperties: { name: null, items: null, text: '' },
    },
    {
      name: 'omits an empty observed attribute',
      args: { label: '' },
      expected: '<x-demo></x-demo>',
    },
    {
      name: 'assigns null to a reflecting property, whose setter decides the attribute',
      args: { name: null },
      expected: '<x-demo name="null"></x-demo>',
    },
    {
      name: 'assigns a set reflecting property',
      args: { name: 'demo' },
      expected: '<x-demo name="demo"></x-demo>',
    },
    {
      name: 'leaves undefined unknown keys unassigned',
      args: { customValue: undefined },
      expected: '<x-demo></x-demo>',
      expectedProperties: { customValue: undefined },
    },
    {
      name: 'assigns null to unknown keys',
      args: { customValue: null },
      expected: '<x-demo></x-demo>',
      expectedProperties: { customValue: null },
    },
    {
      name: 'assigns unknown arg keys as properties',
      args: { customValue: 42 },
      expected: '<x-demo></x-demo>',
      expectedProperties: { customValue: 42 },
    },
    {
      name: 'sets CSS custom properties',
      args: { '--panel-color': 'red' },
      expected: '<x-demo style="--panel-color: red;"></x-demo>',
    },
    {
      name: 'appends default and named slot HTML',
      args: {
        'default-slot': '<strong>Hello</strong>',
        'actions-slot': '<button>Go</button>Text',
      },
      expected:
        '<x-demo><strong>Hello</strong><button slot="actions">Go</button><span slot="actions">Text</span></x-demo>',
    },
    {
      name: 'puts scoped part and state rules before the element',
      args: {
        'panel-part': 'color: red;',
        'active-state': 'border: 0;',
      },
      expected: '<x-demo></x-demo>',
      expectedRules: ['x-demo::part(panel) { color: red; }', 'x-demo:state(active) { border: 0; }'],
    },
    {
      name: 'skips unset slot, CSS custom property, part, state and event args',
      args: {
        'default-slot': null,
        'actions-slot': '',
        'footer-slot': undefined,
        '--panel-color': null,
        '--panel-gap': '',
        '--panel-width': undefined,
        'panel-part': null,
        'active-state': '',
        'my-change-event': undefined,
      },
      expected: '<x-demo></x-demo>',
      expectedProperties: { 'my-change-event': undefined },
    },
    {
      name: 'does not assign method args',
      args: { 'reset-method': vi.fn() },
      expected: '<x-demo></x-demo>',
      expectedProperties: { reset: undefined, 'reset-method': undefined },
    },
    {
      name: 'binds -attr keys as attributes while the bare key stays the same-named property',
      args: { value: 'from property', 'value-attr': 'from attribute' },
      expected: '<x-demo value="from attribute"></x-demo>',
      expectedProperties: { value: 'from property', defaultValue: '' },
    },
    {
      name: 'skips non-primitive and unset -attr values',
      args: { 'value-attr': { text: 'Demo' }, 'label-attr': null },
      expected: '<x-demo></x-demo>',
      expectedProperties: { 'value-attr': undefined },
    },
    {
      name: 'binds an undeclared -attr key to its stem attribute',
      args: { 'data-attr': 'x' },
      expected: '<x-demo data="x"></x-demo>',
    },
    {
      name: 'binds suffix-looking observed attributes before slots',
      args: { 'has-slot': 'yes' },
      expected: '<x-demo has-slot="yes"></x-demo>',
    },
  ])('$name', ({ args, expected, expectedRules = [], expectedProperties = {} }) => {
    const element = document.createElement(X_DEMO_TAG);
    const result = bindArgs(element, args);

    expect(element.outerHTML).toBe(expected);
    expect(result).toEqual(expectedRules);
    for (const [key, value] of Object.entries(expectedProperties)) {
      expect((element as HTMLElement & Record<string, unknown>)[key]).toEqual(value);
    }
  });

  it('binds function-valued event args', () => {
    const handler = vi.fn();
    const element = document.createElement(X_DEMO_TAG);
    bindArgs(element, { 'my-change-event': handler });
    const event = new CustomEvent('my-change');
    element.dispatchEvent(event);

    expect(handler).toHaveBeenCalledWith(event);
  });

  it('does not bind or assign non-function event args', () => {
    const element = document.createElement(X_DEMO_TAG);
    bindArgs(element, { 'my-change-event': 'handler-name' });
    element.dispatchEvent(new CustomEvent('my-change'));

    expect((element as HTMLElement & Record<string, unknown>)['my-change-event']).toBeUndefined();
  });

  it('assigns action twin keys as properties without binding listeners', () => {
    const handler = vi.fn();
    const element = document.createElement(X_DEMO_TAG);
    bindArgs(element, { onMyChange: handler });
    element.dispatchEvent(new CustomEvent('my-change'));

    expect((element as HTMLElement & { onMyChange?: unknown }).onMyChange).toBe(handler);
    expect(handler).not.toHaveBeenCalled();
  });

  it('returns an empty rules list without style rules', () => {
    expect(bindArgs(document.createElement(X_DEMO_TAG), {})).toEqual([]);
  });
});

describe('slottedHtml', () => {
  it.each([
    '<b>A</b>',
    '<b>A</b> <i>B</i>',
    'Hi <b>A</b> there',
    '<b class="x" slot="menu">A</b>',
    '<input value="a"><x-icon />',
    '<!-- note --><b>A</b>',
    '<ul><li>A</li></ul>',
    '<button>Go</button> & <b>x</b>',
  ])('slots %s as Storybook does', (html) => {
    const rendered = document.createElement(X_DEMO_TAG);
    bindArgs(rendered, { 'actions-slot': html });
    const snippet = document.createElement(X_DEMO_TAG);
    snippet.innerHTML = slottedHtml('actions', html);

    expect(snippet.innerHTML).toBe(rendered.innerHTML);
  });
});
