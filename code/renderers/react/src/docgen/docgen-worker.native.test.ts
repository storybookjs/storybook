import { forEachInput, forOneInput } from 'storybook/internal/common';
import { rmSync, writeFileSync } from 'node:fs';

import * as path from 'pathe';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { IndexEntry } from 'storybook/internal/types';

import { dedent } from 'ts-dedent';

import { loadDocgenTypeScript } from '@storybook/component-meta-typescript';
import { loadTestNativeTypeScriptModules } from '@storybook/component-meta-typescript/testing';
import {
  cleanup,
  createTempDir,
  tsconfigJSON,
  writeFiles,
} from '../componentManifest/componentMeta/test-helpers.ts';
import { createDocgenProvider } from './docgen-worker.ts';

vi.mock('@storybook/component-meta-typescript', { spy: true });

let tempDir: string;

beforeEach(async () => {
  vi.mocked(loadDocgenTypeScript).mockResolvedValue({
    api: 'native',
    typescript: await loadTestNativeTypeScriptModules(),
  });
  tempDir = createTempDir('docgen-worker-native');
  vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
});

afterEach(() => {
  vi.mocked(process.cwd).mockRestore();
  cleanup(tempDir);
});

it(
  'hands the docgenSpecifier to the loader and extracts docgen on the native API',
  { timeout: 30_000 },
  async () => {
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'Button.tsx': dedent`
      import React from 'react';
      export interface ButtonProps {
        /** The text of the button. */
        label: string;
        size?: 'small' | 'large';
      }
      export const Button = ({ label, size = 'small' }: ButtonProps) => <button>{label}{size}</button>;
    `,
      'Button.stories.tsx': dedent`
      import { Button } from './Button';
      export default { component: Button, title: 'Forms/Button' };
      export const Primary = { args: { label: 'Hello' } };
    `,
    });

    const typeScriptSpecifier = { specifier: '@typescript/native', configDir: tempDir };
    const docgen = await forOneInput(
      createDocgenProvider({ typeScriptSpecifier })(forEachInput(async () => undefined))
    )({
      entry: {
        type: 'story',
        subtype: 'story',
        id: 'forms-button--primary',
        name: 'Primary',
        title: 'Forms/Button',
        importPath: `./${path.relative(tempDir, files['Button.stories.tsx'])}`,
      } as IndexEntry,
    });

    expect(loadDocgenTypeScript).toHaveBeenCalledWith(typeScriptSpecifier);
    expect(Object.keys(docgen?.argTypes ?? {})).toEqual(['label', 'size']);
    expect(docgen?.argTypes?.label.description).toBe('The text of the button.');
    expect(docgen?.argTypes?.size.table?.defaultValue?.summary).toBe("'small'");
  }
);

it(
  'reads a type from a file created, deleted and created again on the native API',
  { timeout: 30_000 },
  async () => {
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'types.ts': "export type { Size } from './size';",
      'Button.tsx': dedent`
        import React from 'react';
        import type { Size } from './types';
        export const Button = ({ size }: { size: Size }) => <button>{size}</button>;
      `,
      'Button.stories.tsx': dedent`
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button' };
        export const Primary = {};
      `,
    });
    const docgen = forOneInput(
      createDocgenProvider({
        typeScriptSpecifier: { specifier: '@typescript/native', configDir: tempDir },
      })(forEachInput(async () => undefined))
    );
    const sizeType = async () =>
      (
        await docgen({
          entry: {
            type: 'story',
            subtype: 'story',
            id: 'forms-button--primary',
            name: 'Primary',
            title: 'Forms/Button',
            importPath: `./${path.relative(tempDir, files['Button.stories.tsx'])}`,
          } as IndexEntry,
        })
      )?.argTypes?.size?.type;
    expect(await sizeType()).toMatchObject({ name: 'other', value: 'Size' });

    writeFileSync(path.join(tempDir, 'size.ts'), "export type Size = 'small' | 'large';");
    expect(await sizeType()).toMatchObject({ name: 'enum', value: ['small', 'large'] });

    rmSync(path.join(tempDir, 'size.ts'));
    expect(await sizeType()).toMatchObject({ name: 'other', value: 'Size' });

    writeFileSync(path.join(tempDir, 'size.ts'), "export type Size = 'small' | 'large';");
    expect(await sizeType()).toMatchObject({ name: 'enum', value: ['small', 'large'] });
  }
);
