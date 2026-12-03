import * as fs from 'node:fs';
import * as path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import type { StoryRef } from '../getComponentImports.ts';
import { ComponentMetaManager } from './ComponentMetaManager.ts';
import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './test-helpers.ts';
import { loadTestTypeScript } from '@storybook/component-meta-typescript/testing';

const typescript = await loadTestTypeScript();

describe("program roots with typescript.docgenTsconfig: 'stories-only'", () => {
  let tempDir: string | undefined;
  let manager: ComponentMetaManager;

  afterEach(() => {
    manager?.dispose();
    if (tempDir) {
      cleanup(tempDir);
      tempDir = undefined;
    }
  });

  it(
    'roots the program on the stories and on the files that change types without an import',
    { timeout: 30_000 },
    () => {
      tempDir = createTempDir();
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'Button.tsx': dedent`
          import React from 'react';
          export interface ButtonProps { label: string }
          export const Button = (_props: ButtonProps) => <button />;
        `,
        'Button.stories.tsx': `import { Button } from './Button'; export default { component: Button };`,
        'server.ts': `import { Button } from './Button'; export const handler = Button;`,
        'theme.ts': dedent`
          export {};
          declare module './Button' {
            interface ButtonProps { tone?: 'calm' | 'loud' }
          }
        `,
        'globals.d.ts': `declare const __APP_VERSION__: string;`,
      });

      manager = new ComponentMetaManager(typescript, undefined, { tsconfig: 'stories-only' });
      const entries: StoryRef[] = [
        {
          storyPath: files['Button.stories.tsx'],
          component: {
            componentName: 'Button',
            importId: './Button',
            importName: 'Button',
            path: files['Button.tsx'],
            isPackage: false,
          },
        },
      ];
      manager.batchExtract(entries);

      const project = manager.getProjectForFile(files['Button.stories.tsx']);
      expect(project.hasSourceFile(files['server.ts'])).toBe(false);
      expect(project.hasSourceFile(files['theme.ts'])).toBe(true);
      expect(project.hasSourceFile(files['globals.d.ts'])).toBe(true);
      expect(Object.keys(entries[0].component?.reactComponentMeta?.props ?? {}).sort()).toEqual([
        'label',
        'tone',
      ]);
    }
  );

  it(
    'roots the program on every file of the tsconfig without the option',
    { timeout: 30_000 },
    () => {
      tempDir = createTempDir();
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'Button.tsx': `import React from 'react'; export const Button = () => <button />;`,
        'Button.stories.tsx': `import { Button } from './Button'; export default { component: Button };`,
        'server.ts': `import { Button } from './Button'; export const handler = Button;`,
      });

      manager = new ComponentMetaManager(typescript);
      manager.batchExtract([{ storyPath: files['Button.stories.tsx'] }]);

      const project = manager.getProjectForFile(files['Button.stories.tsx']);
      expect(project.hasSourceFile(files['server.ts'])).toBe(true);
    }
  );

  it(
    'keeps a file that an edit turned into an augmentation after another file joins',
    { timeout: 30_000 },
    () => {
      tempDir = createTempDir();
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'Button.tsx': dedent`
          import React from 'react';
          export interface ButtonProps { label: string }
          export const Button = (_props: ButtonProps) => <button />;
        `,
        'Button.stories.tsx': `import { Button } from './Button'; export default { component: Button };`,
        'Card.tsx': dedent`
          import React from 'react';
          export const Card = (_props: { title: string }) => <div />;
        `,
        'theme.ts': `export {};`,
      });
      const ref = (name: 'Button' | 'Card', storyPath: string): StoryRef => ({
        storyPath,
        component: {
          componentName: name,
          importId: `./${name}`,
          importName: name,
          path: files[`${name}.tsx`],
          isPackage: false,
        },
      });

      manager = new ComponentMetaManager(typescript, undefined, { tsconfig: 'stories-only' });
      manager.batchExtract([ref('Button', files['Button.stories.tsx'])]);

      fs.writeFileSync(
        files['theme.ts'],
        `export {};\ndeclare module './Button' { interface ButtonProps { tone?: string } }`
      );
      manager.onFilesChanged([{ filePath: files['theme.ts'], type: 'changed' }]);
      manager.batchExtract([ref('Card', files['Card.tsx'])]);
      const button = ref('Button', files['Button.stories.tsx']);
      manager.batchExtract([button]);

      expect(button.component?.reactComponentMeta?.props).toHaveProperty('tone');
    }
  );

  it('keeps the stories of a nested tsconfig out of the outer program', { timeout: 30_000 }, () => {
    tempDir = createTempDir();
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'Button.tsx': `export const Button = (_props: { label: string }) => null;`,
      'Button.stories.tsx': `import { Button } from './Button'; export default { component: Button };`,
      'app/tsconfig.json': tsconfigJSON(),
      'app/Card.tsx': `export const Card = (_props: { title: string }) => null;`,
      'app/Card.stories.tsx': `import { Card } from './Card'; export default { component: Card };`,
    });

    manager = new ComponentMetaManager(typescript, undefined, { tsconfig: 'stories-only' });
    const rootProject = manager.getProjectForFile(files['Button.stories.tsx']);
    const appProject = manager.getProjectForFile(files['app/Card.stories.tsx']);

    expect(rootProject).not.toBe(appProject);
    expect(rootProject.hasSourceFile(files['Button.stories.tsx'])).toBe(true);
    expect(rootProject.hasSourceFile(files['app/Card.stories.tsx'])).toBe(false);
    expect(appProject.hasSourceFile(files['app/Card.stories.tsx'])).toBe(true);
  });

  it('extracts a component that no story imports', { timeout: 30_000 }, () => {
    tempDir = createTempDir();
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { label: string }) => <button />;
      `,
    });

    manager = new ComponentMetaManager(typescript, undefined, { tsconfig: 'stories-only' });
    const entries: StoryRef[] = [
      {
        storyPath: files['Button.tsx'],
        component: {
          componentName: 'Button',
          importId: './Button',
          importName: 'Button',
          path: files['Button.tsx'],
          isPackage: false,
        },
      },
    ];
    manager.batchExtract(entries);

    expect(entries[0].component?.reactComponentMeta).toMatchObject({
      props: { label: expect.anything() },
    });
  });

  it('roots a story that is created after the program was built', { timeout: 30_000 }, () => {
    tempDir = createTempDir();
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'Button.tsx': `export const Button = (_props: { label: string }) => null;`,
      'Button.stories.tsx': `import { Button } from './Button'; export default { component: Button };`,
    });
    manager = new ComponentMetaManager(typescript, undefined, { tsconfig: 'stories-only' });
    const project = manager.getProjectForFile(files['Button.stories.tsx']);
    expect(project.hasSourceFile(files['Button.stories.tsx'])).toBe(true);

    const [card] = Object.values(
      writeFiles(tempDir, {
        'Card.stories.tsx': `export default { title: 'Card' };`,
      })
    );
    manager.onFilesChanged([{ filePath: card, type: 'created' }]);

    expect(project.hasSourceFile(card)).toBe(true);
  });

  it(
    'picks the roots again when a nested tsconfig appears or goes away',
    { timeout: 30_000 },
    () => {
      tempDir = createTempDir();
      const files = writeFiles(tempDir, {
        'tsconfig.json': tsconfigJSON(),
        'Button.tsx': `export const Button = (_props: { label: string }) => null;`,
        'Button.stories.tsx': `import { Button } from './Button'; export default { component: Button };`,
        'app/Card.stories.tsx': `export default { title: 'Card' };`,
      });
      manager = new ComponentMetaManager(typescript, undefined, { tsconfig: 'stories-only' });
      const project = manager.getProjectForFile(files['Button.stories.tsx']);
      expect(project.hasSourceFile(files['app/Card.stories.tsx'])).toBe(true);

      const nested = path.join(tempDir, 'app/tsconfig.json');
      fs.writeFileSync(nested, tsconfigJSON());
      manager.onConfigChanged(nested, 'created');
      expect(project.hasSourceFile(files['app/Card.stories.tsx'])).toBe(false);

      fs.rmSync(nested);
      manager.onConfigChanged(nested, 'deleted');
      expect(project.hasSourceFile(files['app/Card.stories.tsx'])).toBe(true);
    }
  );
});
