import { utimesSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { formatTemplate } from 'storybook/internal/docs-tools';
import type { IndexEntry } from 'storybook/internal/types';
import { dedent } from 'ts-dedent';

import {
  cleanup,
  createTempDir,
  tsconfigJSON,
  writeFiles,
} from '../componentManifest/componentMeta/test-helpers.ts';
import { invalidateCache } from '../componentManifest/utils.ts';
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
  invalidateCache();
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
      `"const Primary = () => <Button⟦attr label ~" "⟫ label="Save"⟧⟦attr primary ~" "⟫ primary⟧⟦attrs * except=["label","primary"]⟫⟧ />;"`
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
      `import * as Icons from 'my-lib';\nimport { Button, Check } from 'my-lib';`
    );
  });

  it('keeps an external namespace import a story arg renders a member through', async () => {
    tempDir = createTempDir('story-docs-arg-external-namespace');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'node_modules/lucide-react/package.json': JSON.stringify({
        name: 'lucide-react',
        main: 'index.js',
      }),
      'node_modules/lucide-react/index.js': 'export const Clock = () => null;',
      'Button.tsx': dedent`
        import React from 'react';
        export const Button = (_props: { children?: React.ReactNode }) => <button />;
      `,
      'Button.stories.tsx': dedent`
        import React from 'react';
        import { Button } from './Button';
        import * as Icons from 'lucide-react';
        export default { component: Button, title: 'Actions/Button' };
        export const WithIcon = { args: { children: <Icons.Clock /> } };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['Button.stories.tsx'], 'Actions/Button') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(
      `import { Button } from 'my-lib';\nimport * as Icons from 'lucide-react';`
    );
  });

  it('rewrites relative and paths-aliased JSX imports in story args to the package name', async () => {
    tempDir = createTempDir('story-docs-arg-jsx-aliases');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'tsconfig.json': tsconfigJSON({
        compilerOptions: {
          jsx: 'react-jsx',
          strict: true,
          paths: { '@/*': ['./src/*'], '@ui/*': ['./src/ui/*'] },
        },
      }),
      'src/components/card.tsx': dedent`
        import React from 'react';
        export const Card = (_props: { title: string; badges?: React.ReactNode }) => <div />;
      `,
      'src/components/badge.tsx': dedent`
        import React from 'react';
        export const Badge = (_props: { children?: React.ReactNode }) => <span />;
      `,
      'src/ui/pill.tsx': dedent`
        import React from 'react';
        export const Pill = (_props: { children?: React.ReactNode }) => <span />;
      `,
      'src/local/tag.tsx': dedent`
        import React from 'react';
        export const Tag = (_props: { children?: React.ReactNode }) => <span />;
      `,
      'src/local/Card.stories.tsx': dedent`
        import React from 'react';
        import { Badge } from '@/components/badge';
        import { Card } from '@/components/card';
        import { Pill } from '@ui/pill';
        import { Tag } from './tag';
        export default { component: Card, title: 'Components/Card' };
        export const WithBadge = {
          args: { title: 'Hello', badges: <><Badge>New</Badge><Pill>Beta</Pill><Tag>One</Tag></> },
        };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['src/local/Card.stories.tsx'], 'Components/Card') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(`import { Badge, Card, Pill, Tag } from 'my-lib';`);
  });

  it('rewrites relative and aliased non-JSX story arg imports to the package name', async () => {
    tempDir = createTempDir('story-docs-arg-non-jsx-aliases');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'tsconfig.json': tsconfigJSON({
        compilerOptions: {
          jsx: 'react-jsx',
          strict: true,
          paths: { '@/*': ['./src/*'], '@ui/*': ['./src/ui/*'] },
        },
      }),
      'src/components/card.tsx': dedent`
        import React from 'react';
        export const Card = (_props: { icon?: unknown; badge?: unknown; tag?: unknown }) => <div />;
      `,
      'src/components/Card.stories.tsx': dedent`
        import { Card } from '@/components/card';
        import { Badge } from '@/components/badge';
        import { Pill } from '@ui/pill';
        import { makeTag } from './tag';
        export default { component: Card, title: 'Components/Card' };
        export const WithRefs = { args: { badge: Badge, pill: Pill, tag: makeTag() } };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['src/components/Card.stories.tsx'], 'Components/Card') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(`import { Card, Badge, Pill, makeTag } from 'my-lib';`);
  });

  it('rewrites story arg aliases defined in a referenced tsconfig', async () => {
    tempDir = createTempDir('story-docs-arg-solution-tsconfig');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'tsconfig.json': JSON.stringify({
        files: [],
        references: [{ path: './tsconfig.app.json' }],
      }),
      'tsconfig.app.json': JSON.stringify({
        compilerOptions: {
          jsx: 'react-jsx',
          strict: true,
          paths: { '@ui/*': ['./src/ui/*'] },
        },
        include: ['src/**/*.ts', 'src/**/*.tsx'],
      }),
      'src/ui/card.tsx': dedent`
        import React from 'react';
        export const Card = (_props: { badge?: unknown }) => <div />;
      `,
      'src/ui/badge.tsx': 'export const Badge = () => null;',
      'src/ui/Card.stories.tsx': dedent`
        import { Card } from '@ui/card';
        import { Badge } from '@ui/badge';
        export default { component: Card, title: 'Components/Card' };
        export const WithRefs = { args: { badge: Badge } };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['src/ui/Card.stories.tsx'], 'Components/Card') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(`import { Card, Badge } from 'my-lib';`);
  });

  it('rewrites story arg aliases whose paths template uses configDir', async () => {
    tempDir = createTempDir('story-docs-arg-config-dir');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'tsconfig.base.json': JSON.stringify({
        compilerOptions: {
          paths: {
            '@tokens/*': ['${configDir}/src/tokens/*'],
            '@ui/*': ['./src/ui/*'],
          },
        },
      }),
      'tsconfig.json': JSON.stringify({
        extends: './tsconfig.base.json',
        compilerOptions: {
          jsx: 'react-jsx',
          strict: true,
        },
      }),
      'src/ui/card.tsx': dedent`
        import React from 'react';
        export const Card = (_props: { tone?: unknown }) => <div />;
      `,
      'src/tokens/colors.ts': "export const TONE = 'neutral';",
      'src/ui/Card.stories.tsx': dedent`
        import { Card } from '@ui/card';
        import { TONE } from '@tokens/colors';
        export default { component: Card, title: 'Components/Card' };
        export const WithToken = { args: { tone: TONE } };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['src/ui/Card.stories.tsx'], 'Components/Card') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(`import { Card, TONE } from 'my-lib';`);
  });

  it('keeps external packages and workspace packages mapped in paths in story arg imports', async () => {
    tempDir = createTempDir('story-docs-arg-packages');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-lib' }),
      'tsconfig.json': tsconfigJSON({
        compilerOptions: {
          jsx: 'react-jsx',
          strict: true,
          paths: {
            '@/*': ['./src/*'],
            '@acme/icons': ['./packages/icons/src/index.ts'],
          },
        },
      }),
      'node_modules/@acme/icons/package.json': JSON.stringify({
        name: '@acme/icons',
        main: 'index.js',
      }),
      'node_modules/@acme/icons/index.js': 'export const Sparkles = () => null;',
      'src/card.tsx': dedent`
        import React from 'react';
        export const Card = (_props: { icon?: unknown; workspaceIcon?: unknown }) => <div />;
      `,
      'src/Card.stories.tsx': dedent`
        import { Card } from './card';
        import { Clock } from 'lucide-react';
        import { Sparkles } from '@acme/icons';
        export default { component: Card, title: 'Components/Card' };
        export const WithIcons = { args: { icon: Clock, workspaceIcon: Sparkles } };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['src/Card.stories.tsx'], 'Components/Card') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(
      `import { Card } from 'my-lib';\nimport { Clock } from 'lucide-react';\nimport { Sparkles } from '@acme/icons';`
    );
  });

  it('keeps local and aliased story arg imports in a private app package', async () => {
    tempDir = createTempDir('story-docs-arg-private-app');
    const files = writeFiles(tempDir, {
      'package.json': JSON.stringify({ name: 'my-app', private: true }),
      'tsconfig.json': tsconfigJSON({
        compilerOptions: {
          jsx: 'react-jsx',
          strict: true,
          paths: { '@/*': ['./src/*'] },
        },
      }),
      'src/card.tsx': dedent`
        import React from 'react';
        export const Card = (_props: { badge?: unknown; tag?: unknown }) => <div />;
      `,
      'src/Card.stories.tsx': dedent`
        import { Card } from './card';
        import { Badge } from '@/components/badge';
        import { makeTag } from './tag';
        export default { component: Card, title: 'Components/Card' };
        export const WithRefs = { args: { badge: Badge, tag: makeTag() } };
      `,
    });

    const payload = await buildStoryDocsPayload(
      { entry: makeStoryIndexEntry(files['src/Card.stories.tsx'], 'Components/Card') },
      { resolvePath: (p) => (path.isAbsolute(p) ? p : path.join(tempDir!, p)) }
    );

    expect(payload!.import).toBe(
      `import { Card } from './card';\nimport { Badge } from '@/components/badge';\nimport { makeTag } from './tag';`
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
