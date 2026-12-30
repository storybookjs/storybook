import { utimesSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { selectSnippetForStory } from 'storybook/open-service';
import { formatTemplate } from 'storybook/internal/docs-tools';
import type { IndexEntry } from 'storybook/internal/types';
import { dedent } from 'ts-dedent';

import {
  cleanup,
  createTempDir,
  writeFiles,
} from '../componentManifest/componentMeta/test-helpers.ts';
import { buildStoryDocsPayload } from './build-story-docs.ts';

// These tests use real temp dirs rather than `memfs` (the default per AGENTS.md): `buildStoryDocsPayload`
// drives the real resolve + parse pipeline (oxc parser, module resolution of relative component
// imports, tsconfig lookups), which reads from the actual filesystem and cannot run against an
// in-memory volume.

/**
 * Overwrite a file and push its mtime forward so the mtime-aware story-file cache is guaranteed to
 * miss, regardless of the host clock resolution. Mirrors a developer saving an edited story file.
 */
function rewriteStoryFile(filePath: string, content: string): void {
  writeFileSync(filePath, content);
  const future = new Date(Date.now() + 1000);
  utimesSync(filePath, future, future);
}

let tempDir: string | undefined;

function makeStoryIndexEntry(importPath: string, title: string): IndexEntry {
  const componentId = title.split('/').at(-1)!.replace(/\s+/g, '').toLowerCase();
  return {
    id: `${componentId}--primary`,
    name: 'Primary',
    title,
    type: 'story',
    subtype: 'story',
    importPath,
  };
}

afterEach(() => {
  if (tempDir) {
    cleanup(tempDir);
    tempDir = undefined;
  }
});

describe('buildStoryDocsPayload', () => {
  it('uses the declared component name for an args-only story with a local component', async () => {
    tempDir = createTempDir('story-docs-local-component');
    const files = writeFiles(tempDir, {
      'Grid.stories.tsx': dedent`
        import React from 'react';
        const Component = ({ label }: { label: string }) => <div>{label}</div>;
        export default { component: Component, title: 'Curation/Grid' };
        export const WithMedia = { args: { label: 'image' } };
      `,
    });
    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['Grid.stories.tsx'], 'Curation/Grid') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(Object.values(payload!.stories)[0]).toMatchObject({
      snippet: expect.stringContaining('<Component label="image"'),
    });
  });

  it('extracts snippets, descriptions, and imports for one component', async () => {
    tempDir = createTempDir('story-docs-build');

    const files = writeFiles(tempDir, {
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { label: string }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import { Button } from './Button';
        /** Story description */
        export default { component: Button, title: 'Forms/Button' };
        export const Primary = () => <Button label="hi" />;
      `,
    });

    const importPath = files['Button.stories.tsx'];

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(importPath, 'Forms/Button') },
      {
        resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)),
      }
    );

    expect(payload).toBeDefined();
    expect(payload!.id).toBe('button');
    expect(payload!.import).toContain('Button');
    expect(Object.keys(payload!.stories)).toHaveLength(1);
    const [primaryStory] = Object.values(payload!.stories);
    expect(primaryStory).toMatchObject({
      id: expect.stringMatching(/--primary$/),
      name: 'Primary',
    });
    expect(primaryStory!.snippet).toMatch(/<Button label="hi"/);
  });

  it('imports the component as the `@import` tag in its docblock says', async () => {
    tempDir = createTempDir('story-docs-import-tag');

    const files = writeFiles(tempDir, {
      'Button.tsx': dedent`
        import React from 'react';
        /**
         * A button.
         *
         * @import import { Button } from '@acme/ui';
         */
        export const Button = (_props: { label: string }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button' };
        export const Primary = { args: { label: 'hi' } };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Forms/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload?.import).toBe("import { Button } from '@acme/ui';");
  });

  it('carries a template for the preview to fill next to the static snippet', async () => {
    tempDir = createTempDir('story-docs-build');

    const files = writeFiles(tempDir, {
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { label: string; primary?: boolean }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button' };
        export const Primary = { args: { label: 'Save', primary: true } };
        export const Fixed = () => <Button label="Fixed" />;
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Forms/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    const { primary, fixed } = Object.fromEntries(
      Object.values(payload!.stories).map((story) => [story.name.toLowerCase(), story])
    );
    expect(primary!.snippet).toBe('const Primary = () => <Button label="Save" primary />;');
    expect(formatTemplate(primary!.template!)).toMatchInlineSnapshot(
      `"const Primary = () => <Button⟦attr label ~" "⟫ label="Save"⟧⟦attr primary ~" "⟫ primary⟧⟦attrs * except=["label","primary"] separator=" " ~" "⟫⟧ />;"`
    );
    expect(fixed!.snippet).toBe('const Fixed = () => <Button label="Fixed" />;');
    expect(fixed!.template).toEqual(['const Fixed = () => <Button label="Fixed" />;']);
  });

  it('reflects edited story args after the story file changes on disk', async () => {
    tempDir = createTempDir('story-docs-build');

    const files = writeFiles(tempDir, {
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { label: string }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button' };
        export const Primary = () => <Button label="before" />;
      `,
    });

    const importPath = files['Button.stories.tsx'];
    const resolvePath = (p: string) => (path.isAbsolute(p) ? p : path.join(tempDir!, p));
    const entry = makeStoryIndexEntry(importPath, 'Forms/Button');

    const before = await buildStoryDocsPayload({ entry }, { resolvePath });
    expect(Object.values(before!.stories)[0]!.snippet).toMatch(/label="before"/);

    rewriteStoryFile(
      importPath,
      dedent`
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button' };
        export const Primary = () => <Button label="after" />;
      `
    );

    const after = await buildStoryDocsPayload({ entry }, { resolvePath });
    expect(Object.values(after!.stories)[0]!.snippet).toMatch(/label="after"/);
    expect(Object.values(after!.stories)[0]!.snippet).not.toMatch(/label="before"/);
  });

  it('reflects a renamed story after the story file changes on disk', async () => {
    tempDir = createTempDir('story-docs-build');

    const files = writeFiles(tempDir, {
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { label: string }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button' };
        export const Primary = () => <Button label="hi" />;
      `,
    });

    const importPath = files['Button.stories.tsx'];
    const resolvePath = (p: string) => (path.isAbsolute(p) ? p : path.join(tempDir!, p));
    const entry = makeStoryIndexEntry(importPath, 'Forms/Button');

    const before = await buildStoryDocsPayload({ entry }, { resolvePath });
    expect(Object.values(before!.stories).map((s) => s.name)).toEqual(['Primary']);

    rewriteStoryFile(
      importPath,
      dedent`
        import { Button } from './Button';
        export default { component: Button, title: 'Forms/Button' };
        export const Secondary = () => <Button label="hi" />;
      `
    );

    const after = await buildStoryDocsPayload({ entry }, { resolvePath });
    expect(Object.values(after!.stories).map((s) => s.name)).toEqual(['Secondary']);
  });

  it('imports a component once when a story arg also renders it', async () => {
    tempDir = createTempDir('story-docs-arg-component');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'Icon.tsx': dedent`
        import React from 'react';
        export const Icon = () => <i />;
      `,
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { children?: React.ReactNode }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import React from 'react';
        import { Button } from './Button';
        import { Icon } from './Icon';
        export default { component: Button, title: 'Actions/Button' };
        export const WithIcon = { args: { children: <Icon /> } };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(`import { Button, Icon } from 'my-lib';`);
  });

  it('keeps the namespace import a story arg renders a member through', async () => {
    tempDir = createTempDir('story-docs-arg-namespace');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'icons.tsx': dedent`
        import React from 'react';
        export const Check = () => <i />;
      `,
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { children?: React.ReactNode }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import React from 'react';
        import { Button } from './Button';
        import * as Icons from './icons';
        export default { component: Button, title: 'Actions/Button' };
        export const WithIcon = { args: { children: <Icons.Check /> } };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(
      `import { Button, Check } from 'my-lib';\nimport * as Icons from './icons';`
    );
  });

  it('preserves helper imports referenced by parameters.docs.source.code', async () => {
    tempDir = createTempDir('story-docs-authored-imports');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { onClick?: () => void }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import React from 'react';
        import { fn } from 'storybook/test';
        import { Button } from './Button';
        export default { component: Button, title: 'Actions/Button' };
        export const Primary = {
          args: { onClick: fn() },
          parameters: {
            docs: {
              source: {
                code: '<Button onClick={fn()} />',
              },
            },
          },
        };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(
      `import { Button } from 'my-lib';\nimport { fn } from 'storybook/test';`
    );
    expect(selectSnippetForStory(payload, 'actions-button--primary')).toBe(
      `import { Button } from 'my-lib';\nimport { fn } from 'storybook/test';\n\n<Button onClick={fn()} />`
    );
  });

  it('does not duplicate imports when authored code already includes its own import block', async () => {
    tempDir = createTempDir('story-docs-authored-self-contained');
    const authored = `import { Button } from '@acme/ui';\n\nexport const Example = () => <Button />;`;
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { label?: string }) => <button />;
      `,
      'SelfContainedOnly.stories.tsx': dedent`
        import React from 'react';
        import { Button } from './Button';
        export default { component: Button, title: 'Actions/Button' };
        export const Primary = {
          parameters: {
            docs: {
              source: {
                code: ${JSON.stringify(authored)},
              },
            },
          },
        };
      `,
      'Mixed.stories.tsx': dedent`
        import React from 'react';
        import { Button } from './Button';
        export default { component: Button, title: 'Actions/Button' };
        export const Authored = {
          parameters: {
            docs: {
              source: {
                code: ${JSON.stringify(authored)},
              },
            },
          },
        };
        export const Derived = { args: { label: 'Hi' } };
      `,
    });

    const selfContainedPayload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['SelfContainedOnly.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );
    expect(selfContainedPayload!.import).toBeUndefined();
    expect(selectSnippetForStory(selfContainedPayload, 'actions-button--primary')).toBe(authored);

    const mixedPayload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['Mixed.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );
    expect(mixedPayload!.import).toBe(`import { Button } from 'my-lib';`);
    expect(selectSnippetForStory(mixedPayload, 'actions-button--authored')).toBe(authored);
    expect(selectSnippetForStory(mixedPayload, 'actions-button--derived')).toContain(
      `import { Button } from 'my-lib';\n\n`
    );
  });

  it('does not import locally declared names and preserves namespace imports in authored snippets', async () => {
    tempDir = createTempDir('story-docs-authored-scope-and-namespace');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'handlers.ts': `export const save = () => {};`,
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { onClick?: () => void }) => <button />;
      `,
      'LocalDecl.stories.tsx': dedent`
        import React from 'react';
        import { fn } from 'storybook/test';
        import { Button } from './Button';
        export default { component: Button, title: 'Actions/Button' };
        export const Primary = {
          args: { onClick: fn() },
          parameters: {
            docs: {
              source: {
                code: 'const fn = () => {};\\n<Button onClick={fn} />',
              },
            },
          },
        };
      `,
      'NamespaceImport.stories.tsx': dedent`
        import React from 'react';
        import * as handlers from './handlers';
        import { Button } from './Button';
        export default { component: Button, title: 'Actions/Button' };
        export const Primary = {
          parameters: {
            docs: {
              source: {
                code: '<Button onClick={handlers.save} />',
              },
            },
          },
        };
      `,
    });

    const localDeclPayload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['LocalDecl.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );
    expect(localDeclPayload!.import).toBe(`import { Button } from 'my-lib';`);

    const namespacePayload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['NamespaceImport.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );
    expect(namespacePayload!.import).toBe(
      `import { Button } from 'my-lib';\nimport * as handlers from './handlers';`
    );
  });

  it('preserves required component imports when authored code only has a side-effect import', async () => {
    tempDir = createTempDir('story-docs-authored-partial-import');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { label?: string }) => <button />;
      `,
      'PartialImport.stories.tsx': dedent`
        import React from 'react';
        import { Button } from './Button';
        export default { component: Button, title: 'Actions/Button' };
        export const Primary = {
          parameters: {
            docs: {
              source: {
                code: "import './theme.css';\\n<Button />",
              },
            },
          },
        };
      `,
      'MixedPartial.stories.tsx': dedent`
        import React from 'react';
        import { Button } from './Button';
        export default { component: Button, title: 'Actions/Button' };
        export const Authored = {
          parameters: {
            docs: {
              source: {
                code: "import './theme.css';\\n<Button />",
              },
            },
          },
        };
        export const Derived = { args: { label: 'Hi' } };
      `,
    });

    const singlePayload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['PartialImport.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );
    expect(singlePayload!.import).toBeUndefined();
    expect(selectSnippetForStory(singlePayload, 'actions-button--primary')).toBe(
      `import { Button } from 'my-lib';\nimport './theme.css';\n<Button />`
    );

    const mixedPayload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['MixedPartial.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );
    expect(selectSnippetForStory(mixedPayload, 'actions-button--authored')).toBe(
      `import { Button } from 'my-lib';\nimport './theme.css';\n<Button />`
    );
    expect(selectSnippetForStory(mixedPayload, 'actions-button--derived')).toContain(
      `import { Button } from 'my-lib';\n\n`
    );
  });

  it('retains imports referenced only in TypeScript type annotations and keeps client directives first', async () => {
    tempDir = createTempDir('story-docs-authored-types-and-directives');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'types.ts': `export interface ButtonProps { label?: string }\nexport declare const defaultProps: ButtonProps;`,
      'handlers.ts': `export const save = () => {};`,
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { label?: string; onClick?: () => void }) => <button />;
      `,
      'TypeAnnotation.stories.tsx': dedent`
        import React from 'react';
        import type { ButtonProps, defaultProps } from './types';
        import { save } from './handlers';
        import { Button } from './Button';
        export default { component: Button, title: 'Actions/Button' };
        export const Primary = {
          parameters: {
            docs: {
              source: {
                code: 'type save = () => void;\\nconst Example = (props: ButtonProps & typeof defaultProps) => <Button {...props} onClick={save} />;',
              },
            },
          },
        };
      `,
      'ClientDirective.stories.tsx': dedent`
        import React, { useState } from 'react';
        import { Button } from './Button';
        export default { component: Button, title: 'Actions/Button' };
        export const WithPartialImport = {
          parameters: {
            docs: {
              source: {
                code: "'use client';\\nimport { Button } from 'my-lib';\\nconst Example = () => { const [open] = useState(false); return <Button label={String(open)} />; };",
              },
            },
          },
        };
        export const WithoutImport = {
          parameters: {
            docs: {
              source: {
                code: "'use client';\\nconst Example = () => { const [open] = useState(false); return <Button label={String(open)} />; };",
              },
            },
          },
        };
      `,
    });

    const typePayload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['TypeAnnotation.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );
    expect(typePayload!.import).toBe(
      `import { Button } from 'my-lib';\nimport type { ButtonProps, defaultProps } from './types';\nimport { save } from './handlers';`
    );

    const directivePayload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['ClientDirective.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );
    expect(selectSnippetForStory(directivePayload, 'actions-button--with-partial-import')).toBe(
      `'use client';\nimport { useState } from 'react';\nimport { Button } from 'my-lib';\nconst Example = () => { const [open] = useState(false); return <Button label={String(open)} />; };`
    );
    expect(selectSnippetForStory(directivePayload, 'actions-button--without-import')).toBe(
      `'use client';\nimport { Button } from 'my-lib';\nimport { useState } from 'react';\n\nconst Example = () => { const [open] = useState(false); return <Button label={String(open)} />; };`
    );
  });

  it('returns undefined when the story file is missing', async () => {
    tempDir = createTempDir('story-docs-build');

    const payload = await buildStoryDocsPayload(
      {
        entry: makeStoryIndexEntry('does-not-exist.stories.tsx', 'Missing/Component'),
      },
      {
        resolvePath: (p) => path.join(tempDir!, p),
      }
    );

    expect(payload).toBeUndefined();
  });
});
