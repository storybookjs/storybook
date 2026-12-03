import { afterEach, describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import type { StoryRef } from '../getComponentImports.ts';
import { ComponentMetaManager } from './ComponentMetaManager.ts';
import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './test-helpers.ts';
import { loadTestTypeScript } from '@storybook/component-meta-typescript/testing';

const typescript = await loadTestTypeScript();

const button = dedent`
  import React from 'react';
  export interface ButtonProps { label: string }
  export const Button = (_props: ButtonProps) => <button />;
`;
const story = `import { Button } from './Button'; export default { component: Button };`;
const augmentation = dedent`
  export {};
  declare module './Button' {
    interface ButtonProps { tone?: 'calm' | 'loud' }
  }
`;

describe("ComponentMetaManager with typescript.docgenTsconfig: 'stories-only'", () => {
  let tempDir: string | undefined;
  let manager: ComponentMetaManager | undefined;

  afterEach(() => {
    manager?.dispose();
    manager = undefined;
    if (tempDir) {
      cleanup(tempDir);
      tempDir = undefined;
    }
  });

  const setup = (files: Record<string, string>, docgenTsconfig?: string) => {
    tempDir = createTempDir();
    const paths = writeFiles(tempDir, { 'tsconfig.json': tsconfigJSON(), ...files });
    manager = new ComponentMetaManager(typescript, undefined, { tsconfig: docgenTsconfig });
    return paths;
  };

  const extract = (paths: Record<string, string>, component = 'Button') => {
    const entry: StoryRef = {
      storyPath: paths[`${component}.stories.tsx`] ?? paths[`${component}.tsx`],
      component: {
        componentName: component,
        importId: `./${component}`,
        importName: component,
        path: paths[`${component}.tsx`],
        isPackage: false,
      },
    };
    manager!.batchExtract([entry]);
    return Object.keys(entry.component?.reactComponentMeta?.props ?? {}).sort();
  };

  it(
    'roots the program on the stories and declaration files, not on other files',
    { timeout: 30_000 },
    () => {
      const paths = setup(
        {
          'Button.tsx': button,
          'Button.stories.tsx': story,
          'server.ts': `import { Button } from './Button'; export const handler = Button;`,
          'globals.d.ts': `declare const __APP_VERSION__: string;`,
        },
        'stories-only'
      );

      expect(extract(paths)).toEqual(['label']);
      const project = manager!.getProjectForFile(paths['Button.stories.tsx']);
      expect(project.hasSourceFile(paths['Button.tsx'])).toBe(true);
      expect(project.hasSourceFile(paths['globals.d.ts'])).toBe(true);
      expect(project.hasSourceFile(paths['server.ts'])).toBe(false);
    }
  );

  it(
    'roots the program on every file of the tsconfig without the option',
    { timeout: 30_000 },
    () => {
      const paths = setup({
        'Button.tsx': button,
        'Button.stories.tsx': story,
        'server.ts': `import { Button } from './Button'; export const handler = Button;`,
      });

      extract(paths);

      expect(
        manager!.getProjectForFile(paths['Button.stories.tsx']).hasSourceFile(paths['server.ts'])
      ).toBe(true);
    }
  );

  it('extracts a component that no story imports', { timeout: 30_000 }, () => {
    const paths = setup({ 'Button.tsx': button }, 'stories-only');

    expect(extract(paths)).toEqual(['label']);
  });

  it('roots a story that is created after the program was built', { timeout: 30_000 }, () => {
    const paths = setup({ 'Button.tsx': button, 'Button.stories.tsx': story }, 'stories-only');
    const project = manager!.getProjectForFile(paths['Button.stories.tsx']);
    extract(paths);

    const { 'Card.stories.tsx': card } = writeFiles(tempDir!, {
      'Card.stories.tsx': `export default { title: 'Card' };`,
    });
    manager!.onFilesChanged([{ filePath: card, type: 'created' }]);

    expect(project.hasSourceFile(card)).toBe(true);
  });

  it('picks up a created file that a component already imports', { timeout: 30_000 }, () => {
    const paths = setup(
      {
        'Button.tsx': dedent`
          import React from 'react';
          import type { ButtonProps } from './types';
          export const Button = (_props: ButtonProps) => <button />;
        `,
        'Button.stories.tsx': story,
      },
      'stories-only'
    );
    expect(extract(paths)).toEqual([]);

    const { 'types.ts': types } = writeFiles(tempDir!, {
      'types.ts': `export interface ButtonProps { label: string }`,
    });
    manager!.onFilesChanged([{ filePath: types, type: 'created' }]);

    expect(extract(paths)).toEqual(['label']);
  });

  // The trade-off of the value: a `.ts` file that no story imports is not in the program.
  it(
    'does not see a module augmentation in a .ts file that no story imports',
    { timeout: 30_000 },
    () => {
      const paths = setup(
        { 'Button.tsx': button, 'Button.stories.tsx': story, 'theme.ts': augmentation },
        'stories-only'
      );

      expect(extract(paths)).toEqual(['label']);
    }
  );

  it('sees the same augmentation in a .d.ts file', { timeout: 30_000 }, () => {
    const paths = setup(
      { 'Button.tsx': button, 'Button.stories.tsx': story, 'theme.d.ts': augmentation },
      'stories-only'
    );

    expect(extract(paths)).toEqual(['label', 'tone']);
  });

  // The outer tsconfig also lists the stories of a nested one, so its program roots on them too.
  // Each story still gets its own tsconfig, so only memory is affected.
  it('roots the outer program on the stories of a nested tsconfig too', { timeout: 30_000 }, () => {
    const paths = setup(
      {
        'Button.tsx': button,
        'Button.stories.tsx': story,
        'app/tsconfig.json': tsconfigJSON(),
        'app/Card.tsx': `export const Card = (_props: { title: string }) => null;`,
        'app/Card.stories.tsx': `import { Card } from './Card'; export default { component: Card };`,
      },
      'stories-only'
    );
    const rootProject = manager!.getProjectForFile(paths['Button.stories.tsx']);
    const appProject = manager!.getProjectForFile(paths['app/Card.stories.tsx']);
    extract(paths);

    expect(rootProject).not.toBe(appProject);
    expect(rootProject.hasSourceFile(paths['app/Card.stories.tsx'])).toBe(true);
  });
});
