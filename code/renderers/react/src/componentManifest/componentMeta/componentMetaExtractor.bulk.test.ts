import { describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import { extract, extractFromStory } from './componentMetaExtractor.test-helpers.ts';

describe('bulk source filtering', () => {
  it('filters HTML attributes exceeding the threshold', async () => {
    const entry = await extract(
      'Button',
      dedent`
        import React from 'react';
        interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
          variant: 'primary' | 'secondary';
          label: string;
        }
        export const Button = (props: ButtonProps) => <button />;
      `
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: { variant: { required: true }, label: { required: true } },
    });
    expect(entry.component?.reactComponentMeta?.props).not.toHaveProperty('onClick');
    expect(entry.component?.reactComponentMeta?.props).not.toHaveProperty('className');
  });

  it('filters a prop another declaration file adds to React HTML attributes', async () => {
    // Next.js ships `@vercel/og` types that augment HTMLAttributes with a Tailwind `tw` prop.
    const entry = await extractFromStory(
      {
        'augmented/og.d.ts': dedent`
          import 'react';
          declare module 'react' {
            interface HTMLAttributes<T> {
              /** Specify styles using Tailwind CSS classes. */
              tw?: string;
            }
          }
        `,
        'augmented/Button.tsx': dedent`
          /// <reference path="./og.d.ts" />
          import React from 'react';
          interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
            label: string;
          }
          export const Button = (props: ButtonProps) => <button />;
        `,
        'augmented/Button.stories.tsx': dedent`
          import { Button } from './Button';
          export default { component: Button };
          export const Primary = {};
        `,
      },
      'augmented/Button.stories.tsx'
    );

    expect(Object.keys(entry.component?.reactComponentMeta?.props ?? {})).toEqual(['label']);
  });

  it('keeps props from large library interfaces', async () => {
    const libraryProps = [
      'open',
      'title',
      'onOk',
      ...Array.from({ length: 28 }, (_, index) => `prop${index}`),
    ]
      .map((name) => `  ${name}: string;`)
      .join('\n');
    const entry = await extractFromStory(
      {
        'library/props.d.ts': `export interface LibraryProps {\n${libraryProps}\n}`,
        'library/Component.tsx': dedent`
          import type { LibraryProps } from './props';
          export const Component = (props: LibraryProps) => <div />;
        `,
        'library/Component.stories.tsx': dedent`
          import { Component } from './Component';
          export default { component: Component };
          export const Primary = {};
        `,
      },
      'library/Component.stories.tsx'
    );

    expect(Object.keys(entry.component?.reactComponentMeta?.props ?? {})).toHaveLength(31);
    expect(entry.component?.reactComponentMeta?.props).toMatchObject({
      open: expect.anything(),
      title: expect.anything(),
      onOk: expect.anything(),
    });
  });

  it('keeps large library interfaces with style-related names', async () => {
    const libraryProps = Array.from(
      { length: 31 },
      (_, index) => `  prop${index}: string;`
    ).join('\n');
    const entry = await extractFromStory(
      {
        'node_modules/library/index.d.ts': `export interface TableStyleProps {\n${libraryProps}\n}`,
        'node_modules/library/Component.tsx': dedent`
          import type { TableStyleProps } from './index';
          export const Component = (props: TableStyleProps) => <table />;
        `,
        'node_modules/library/Component.stories.tsx': dedent`
          import { Component } from './Component';
          export default { component: Component };
          export const Primary = {};
        `,
      },
      'node_modules/library/Component.stories.tsx'
    );

    expect(Object.keys(entry.component?.reactComponentMeta?.props ?? {})).toHaveLength(31);
    expect(entry.component?.reactComponentMeta?.props).toHaveProperty('prop0');
  });

  it('keeps library props with the same parent name as React types', async () => {
    const ownProps = Array.from(
      { length: 31 },
      (_, index) => `  own${index}: string;`
    ).join('\n');
    const entry = await extractFromStory(
      {
        'node_modules/library/index.d.ts': dedent`
          import type * as React from 'react';
          export interface HTMLAttributes<T> extends React.HTMLAttributes<T> {
            ${ownProps}
          }
        `,
        'node_modules/library/Component.tsx': dedent`
          import type { HTMLAttributes } from './index';
          export const Component = (props: HTMLAttributes<HTMLDivElement>) => <div />;
        `,
        'node_modules/library/Component.stories.tsx': dedent`
          import { Component } from './Component';
          export default { component: Component };
          export const Primary = {};
        `,
      },
      'node_modules/library/Component.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta?.props).toHaveProperty('own0');
    expect(entry.component?.reactComponentMeta?.props).not.toHaveProperty('onClick');
  });

  it('filters large generated style interfaces from custom output directories', async () => {
    const styleProps = Array.from(
      { length: 31 },
      (_, index) => `  css${index}: string;`
    ).join('\n');
    const entry = await extractFromStory(
      {
        'generated-css/types.d.ts': `export interface CustomOptions {\n${styleProps}\n}`,
        'generated-css/Component.tsx': dedent`
          import type { CustomOptions } from './types';
          export const Component = (props: CustomOptions) => <div />;
        `,
        'generated-css/Component.stories.tsx': dedent`
          import { Component } from './Component';
          export default { component: Component };
          export const Primary = {};
        `,
      },
      'generated-css/Component.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta?.props).toEqual({});
  });

  it('filters large DOM interfaces', async () => {
    const entry = await extract(
      'Button',
      dedent`
        interface ButtonProps extends GlobalEventHandlers {
          label: string;
        }
        export const Button = (props: ButtonProps) => <button />;
      `
    );

    expect(entry.component?.reactComponentMeta?.props).toHaveProperty('label');
    expect(entry.component?.reactComponentMeta?.props).not.toHaveProperty('onclick');
  });

  it('keeps props inherited through a generic library component', async () => {
    const entry = await extractFromStory(
      {
        'base-ui/combobox.d.ts': dedent`
          import type * as React from 'react';
          export declare const Combobox: {
            Root: <T>(props: {
              items: T[];
              value: T;
              onValueChange: (value: T) => void;
              disabled?: boolean;
              prop0: string;
              prop1: string;
              prop2: string;
              prop3: string;
              prop4: string;
              prop5: string;
              prop6: string;
              prop7: string;
              prop8: string;
              prop9: string;
              prop10: string;
              prop11: string;
              prop12: string;
              prop13: string;
              prop14: string;
              prop15: string;
              prop16: string;
              prop17: string;
              prop18: string;
              prop19: string;
              prop20: string;
              prop21: string;
              prop22: string;
              prop23: string;
              prop24: string;
              prop25: string;
              prop26: string;
              prop27: string;
              prop28: string;
              prop29: string;
              prop30: string;
            }) => React.ReactElement;
          };
        `,
        'base-ui/ExampleSelect.tsx': dedent`
          import type * as React from 'react';
          import { Combobox } from './combobox';
          type ExampleSelectProps = React.ComponentProps<typeof Combobox.Root<string>> & {
            hint?: string;
          };
          export const ExampleSelect = (props: ExampleSelectProps) => <div />;
        `,
        'base-ui/ExampleSelect.stories.tsx': dedent`
          import { ExampleSelect } from './ExampleSelect';
          export default { component: ExampleSelect };
          export const Primary = {};
        `,
      },
      'base-ui/ExampleSelect.stories.tsx'
    );

    expect(entry.component?.reactComponentMeta?.props).toMatchObject({
      items: expect.anything(),
      value: expect.anything(),
      onValueChange: expect.anything(),
      disabled: expect.anything(),
      hint: expect.anything(),
    });
  });

  it('keeps HTML attributes when Pick narrows below the threshold', async () => {
    const entry = await extract(
      'Button',
      dedent`
        import React from 'react';
        type ButtonProps = Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'disabled' | 'type'> & {
          label: string;
        };
        export const Button = (props: ButtonProps) => <button />;
      `
    );

    expect(entry.component?.reactComponentMeta).toMatchObject({
      props: {
        disabled: { required: false },
        type: { required: false },
        label: { required: true },
      },
    });
  });
});
