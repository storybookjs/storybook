import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { moduleScopeExport } from './module-scope.ts';

describe('moduleScopeExport', () => {
  it('hands out every name at the top of the file: what it imports and what it declares', () => {
    const code = `import { fn } from 'storybook/test';
import React, { useState } from 'react';
import preview from '../.storybook/preview';
import { Button as Knob } from './Button';
import './button.css';
const SIZES = ['sm', 'lg'], [first, { second = 2, ...rest }] = [1, {}];
const meta = preview.meta({ component: Knob, args: { onClick: fn() } });
function helper() { return React.version; }
export class Model {}
export default function Named() {}
export const Primary = meta.story({ render: () => { const inner = useState(); return inner; } });
`;

    expect(moduleScopeExport(code, code)).toMatchInlineSnapshot(
      `"export const __moduleScope = () => ({ fn, React, useState, preview, Knob, SIZES, first, second, rest, meta, helper, Model, Named, Primary });"`
    );
  });

  it('hands out only the names the author wrote that still have a value', () => {
    const source = `import type { Meta } from '@storybook/react';
import { Button, type ButtonProps } from './Button';
interface Local {}
enum Size { Small = 'small' }
const args: ButtonProps = { size: Size.Small };
export const Primary = { render: () => <Button {...args} /> } satisfies Meta;
`;
    const code = `import { setup as __sbInitializePreviewGlobals } from 'virtual:preview-runtime';
__sbInitializePreviewGlobals();
import { jsx as _jsx } from 'react/jsx-runtime';
import { Button } from './Button';
var Size = ((Size2) => { Size2.Small = 'small'; return Size2; })(Size || {});
const args = { size: Size.Small };
var _c;
export const Primary = { render: () => _jsx(Button, { ...args }) };
`;

    expect(moduleScopeExport(code, source, 'Button.stories.tsx')).toMatchInlineSnapshot(
      `"export const __moduleScope = () => ({ Button, args, Primary, Size });"`
    );
  });

  it('hands out an import only when the compiled file uses it, so a build treats it as before', () => {
    const source = `import { Meta } from '@storybook/react';
import { Button, Stale } from './Button';
import * as unused from './unused';
export const Primary = { component: Button } satisfies Meta;
`;
    const code = `import { Meta } from '@storybook/react';
import { Button, Stale } from './Button';
import * as unused from './unused';
export const Primary = { component: Button };
`;

    expect(moduleScopeExport(code, source, 'Button.stories.tsx')).toMatchInlineSnapshot(
      `"export const __moduleScope = () => ({ Button, Primary });"`
    );
  });

  it('hands out only the members a file reads off a namespace, so a build can drop the rest', () => {
    const source = `import * as icons from './icons';
export const Primary = { args: { icon: icons.Plus, more: icons.Minus }, render: () => <icons.Plus /> };
`;
    const code = `import { jsx } from 'react/jsx-runtime';
import * as icons from './icons';
export const Primary = { args: { icon: icons.Plus, more: icons.Minus }, render: () => jsx(icons.Plus, {}) };
`;

    expect(moduleScopeExport(code, source, 'Button.stories.tsx')).toMatchInlineSnapshot(
      `"export const __moduleScope = () => ({ icons: {Plus: icons.Plus, Minus: icons.Minus}, Primary });"`
    );
  });

  it.each([
    ['passed as a value', 'export const Primary = { args: { icons } };'],
    ['read by a computed key', 'export const Primary = { args: { icon: icons["Plus"] } };'],
    ['exported', 'export { icons };'],
  ])('hands out a namespace whole when it is %s', (_, usage) => {
    const code = `import * as icons from './icons';\n${usage}`;

    expect(moduleScopeExport(code, code)).toContain('({ icons');
  });

  it('does not take a shadowing local for the namespace', () => {
    const code = `import * as icons from './icons';
export const Primary = { render: (icons) => icons, args: { icon: icons.Plus } };
`;

    expect(moduleScopeExport(code, code)).toContain('icons: {Plus: icons.Plus}');
  });

  it('adds a module that runs, and hands out the bindings the file itself uses', async () => {
    const code = `import * as os from 'node:os';
import path from 'node:path';
let count = 0;
export const increment = () => ++count;
export const all = [os.tmpdir(), path.sep];
`;
    const url = `data:text/javascript,${encodeURIComponent(`${code}\n${moduleScopeExport(code, code)}`)}`;
    const { __moduleScope, increment } = await import(/* @vite-ignore */ url);

    increment();

    expect(__moduleScope()).toEqual({
      os: { tmpdir },
      path,
      count: 1,
      increment,
      all: [tmpdir(), path.sep],
    });
  });

  it.each([
    [
      'a CommonJS file, whose names the author did not write',
      `var _Button = require('./Button');\nexports.Primary = { component: _Button.Button };`,
      `import { Button } from './Button';\nexport const Primary = { component: Button };`,
    ],
    ['a file that does not parse', 'export const Primary = {', 'export const Primary = {'],
    [
      'a file that already uses the name',
      'export const Primary = {};\nexport const __moduleScope = () => ({});',
      'export const Primary = {};\nexport const __moduleScope = () => ({});',
    ],
  ])('adds nothing to %s', (_, code, source) => {
    expect(moduleScopeExport(code, source)).toBeUndefined();
  });
});
