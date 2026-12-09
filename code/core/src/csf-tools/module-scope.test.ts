import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { moduleScopeRegistration } from './module-scope.ts';

describe('moduleScopeRegistration', () => {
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

    expect(moduleScopeRegistration(code, code, './Button.stories.ts')).toMatchInlineSnapshot(
      `"(globalThis.__STORYBOOK_MODULE_SCOPES__ ||= {})["./Button.stories.ts"] = () => ({ fn, React, useState, preview, Knob, SIZES, first, second, rest, meta, helper, Model, Named, Primary });"`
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

    expect(moduleScopeRegistration(code, source, './Button.stories.tsx')).toMatchInlineSnapshot(
      `"(globalThis.__STORYBOOK_MODULE_SCOPES__ ||= {})["./Button.stories.tsx"] = () => ({ Button, args, Primary, Size });"`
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

    expect(moduleScopeRegistration(code, source, './Button.stories.tsx')).toMatchInlineSnapshot(
      `"(globalThis.__STORYBOOK_MODULE_SCOPES__ ||= {})["./Button.stories.tsx"] = () => ({ Button, Primary });"`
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

    expect(moduleScopeRegistration(code, source, './Button.stories.tsx')).toMatchInlineSnapshot(
      `"(globalThis.__STORYBOOK_MODULE_SCOPES__ ||= {})["./Button.stories.tsx"] = () => ({ icons: {Plus: icons.Plus, Minus: icons.Minus}, Primary });"`
    );
  });

  it.each([
    ['passed as a value', 'export const Primary = { args: { icons } };'],
    ['read by a computed key', 'export const Primary = { args: { icon: icons["Plus"] } };'],
    ['exported', 'export { icons };'],
  ])('hands out a namespace whole when it is %s', (_, usage) => {
    const code = `import * as icons from './icons';\n${usage}`;

    expect(moduleScopeRegistration(code, code, './Button.stories.ts')).toContain('({ icons');
  });

  it('does not take a shadowing local for the namespace', () => {
    const code = `import * as icons from './icons';
export const Primary = { render: (icons) => icons, args: { icon: icons.Plus } };
`;

    expect(moduleScopeRegistration(code, code, './Button.stories.ts')).toContain(
      'icons: {Plus: icons.Plus}'
    );
  });

  it('hands out the bindings the file itself uses, beside its exports and not among them', async () => {
    const code = `import * as os from 'node:os';
import path from 'node:path';
let count = 0;
export const increment = () => ++count;
export const all = [os.tmpdir(), path.sep];
`;
    const url = `data:text/javascript,${encodeURIComponent(`${code}\n${moduleScopeRegistration(code, code, './Button.stories.ts')}`)}`;
    const exports = await import(/* @vite-ignore */ url);

    exports.increment();

    expect(Object.keys(exports)).toEqual(['all', 'increment']);
    expect(globalThis.__STORYBOOK_MODULE_SCOPES__?.['./Button.stories.ts']?.()).toEqual({
      os: { tmpdir },
      path,
      count: 1,
      increment: exports.increment,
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
  ])('adds nothing to %s', (_, code, source) => {
    expect(moduleScopeRegistration(code, source, './Button.stories.ts')).toBeUndefined();
  });
});
