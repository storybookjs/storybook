import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { dirname, join, normalize } from 'pathe';
import { describe, expect, it } from 'vitest';

const PACKAGE_ROOT = join(import.meta.dirname, '../..');
const require = createRequire(import.meta.url);

// Resolves an entry of a package of this monorepo to its built file. Other packages are not followed.
const resolveEntry = (specifier: string) => {
  const name = specifier.split('/', specifier.startsWith('@') ? 2 : 1).join('/');
  let manifest: string;
  try {
    manifest = normalize(require.resolve(`${name}/package.json`));
  } catch {
    return undefined;
  }
  if (manifest.includes('/node_modules/')) {
    return undefined;
  }
  const target = JSON.parse(readFileSync(manifest, 'utf-8')).exports[
    `.${specifier.slice(name.length)}`
  ];
  if (!target) {
    return undefined;
  }
  return join(dirname(manifest), typeof target === 'string' ? target : target.default);
};

const PORTABLE_ENTRY = 'storybook/internal/preview-api/portable';
const GUARDED_ENTRIES = [
  'storybook/internal/csf',
  'storybook/actions',
  'storybook/actions/decorator',
  '@storybook/react',
  '@storybook/react/preview',
  '@storybook/react/entry-preview',
  '@storybook/react/entry-preview-argtypes',
  '@storybook/react/entry-preview-docs',
  '@storybook/html',
  '@storybook/html/entry-preview',
  '@storybook/html/entry-preview-docs',
  '@storybook/preact',
  '@storybook/preact/entry-preview',
  '@storybook/server/entry-preview',
  '@storybook/svelte',
  '@storybook/svelte/entry-preview',
  '@storybook/svelte/entry-preview-docs',
  '@storybook/svelte/internal/svelte-csf/component-helpers',
  '@storybook/svelte/internal/svelte-csf/create-runtime-stories',
  '@storybook/vue3',
  '@storybook/vue3/entry-preview',
  '@storybook/vue3/entry-preview-docs',
  '@storybook/web-components',
  '@storybook/web-components/entry-preview',
  '@storybook/web-components/entry-preview-argtypes',
  '@storybook/web-components/entry-preview-docs',
  '@storybook/angular',
  '@storybook/angular/client/config',
  '@storybook/angular/client/docs/config',
  '@storybook/angular-vite',
  '@storybook/angular-vite/client/config',
  '@storybook/angular-vite/client/docs/config',
  '@storybook/nextjs',
  '@storybook/nextjs/preview',
  '@storybook/nextjs-vite',
  '@storybook/nextjs-vite/preview',
  '@storybook/sveltekit',
  '@storybook/sveltekit/preview',
  '@storybook/tanstack-react/react-router',
  '@storybook/addon-links',
  '@storybook/addon-links/preview',
  '@storybook/addon-themes',
  'storybook-addon-pseudo-states/preview',
  '@storybook/addon-vitest/internal/setup-file',
  '@storybook/addon-vitest/internal/setup-file-with-project-annotations',
  '@storybook/addon-vitest/internal/setup-file.browser.4',
  '@storybook/addon-vitest/internal/test-utils',
];
const isBuilt = (entry: string) => existsSync(resolveEntry(entry)!);
const BUILT = isBuilt(PORTABLE_ENTRY);

const IMPORTED_PACKAGES = [
  'storybook/internal/client-logger',
  'storybook/internal/core-events',
  'storybook/internal/csf/csf-utils',
  'storybook/internal/preview-errors',
];

const BUNDLED_SOURCES = [
  'node_modules/@ngard/tiny-isequal',
  'node_modules/es-toolkit',
  'node_modules/ts-dedent',
  'src',
  'src/channels',
  'src/client-logger',
  'src/core-events',
  'src/csf',
  'src/docs-tools/shared.ts',
  'src/preview-api/modules/addons',
  'src/preview-api/modules/preview-web',
  'src/preview-api/modules/preview-web/render',
  'src/preview-api/modules/store',
  'src/preview-api/modules/store/csf',
  'src/shared/constants',
];

const SIZE_BUDGET_BYTES = 175_000;

const STATIC_IMPORT_RE = /^(?:import\s*|(?:import|export)\b[^'"`;]*?\bfrom\s*)"([^"]+)"/gm;
// esbuild writes the path of each module it bundles in a comment above that module's code.
const BUNDLED_MODULE_RE = /^\/\/ (?:\.\.[\\/])*((?:src|node_modules)[\\/].+)$/gm;

function toBundledSource(modulePath: string) {
  if (BUNDLED_SOURCES.includes(modulePath)) {
    return modulePath;
  }
  const [packagePath, ...outerPackages] = modulePath.split('node_modules/').reverse();
  if (outerPackages.length === 0) {
    return dirname(packagePath);
  }
  const [scope, name] = packagePath.split('/');
  return `node_modules/${scope.startsWith('@') ? `${scope}/${name}` : scope}`;
}

function readStaticImportClosure(entry: string) {
  const files = new Set<string>();
  const importedPackages = new Set<string>();
  const bundledModules = new Set<string>();
  let bytes = 0;

  const coreDist = join(PACKAGE_ROOT, 'dist');
  const queue = [resolveEntry(entry)!];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (files.has(file)) {
      continue;
    }
    files.add(file);
    const code = readFileSync(file, 'utf-8');
    bytes += Buffer.byteLength(code);

    if (file.startsWith(coreDist)) {
      for (const [, modulePath] of code.matchAll(BUNDLED_MODULE_RE)) {
        bundledModules.add(normalize(modulePath));
      }
    }
    for (const [, specifier] of code.matchAll(STATIC_IMPORT_RE)) {
      if (specifier.startsWith('.')) {
        queue.push(join(dirname(file), specifier));
      } else {
        importedPackages.add(specifier);
        const entryOfKnownPackage = resolveEntry(specifier);
        if (entryOfKnownPackage) {
          queue.push(entryOfKnownPackage);
        }
      }
    }
  }

  return {
    importedPackages: [...importedPackages].sort(),
    bundledModules: [...bundledModules],
    bundledSources: [...new Set([...bundledModules].map(toBundledSource))].sort(),
    bytes,
  };
}

it.runIf(process.env.CI)('every entry of this suite is built before it runs', () => {
  expect([PORTABLE_ENTRY, ...GUARDED_ENTRIES].filter((entry) => !isBuilt(entry))).toEqual([]);
});

describe('the static import closure of storybook/internal/preview-api/portable', () => {
  it.runIf(BUILT)('imports only the leaf entries of storybook', () => {
    expect(readStaticImportClosure(PORTABLE_ENTRY).importedPackages).toEqual(IMPORTED_PACKAGES);
  });

  it.runIf(BUILT)('bundles only the sources of the story runtime and its leaves', () => {
    expect(readStaticImportClosure(PORTABLE_ENTRY).bundledSources).toEqual(BUNDLED_SOURCES);
  });

  it.runIf(BUILT)('stays within its size budget', () => {
    expect(readStaticImportClosure(PORTABLE_ENTRY).bytes).toBeLessThan(SIZE_BUDGET_BYTES);
  });
});

describe('the preview shell', () => {
  const readPreviewShell = () => {
    const portable = readStaticImportClosure(PORTABLE_ENTRY).bundledModules;
    return readStaticImportClosure('storybook/preview-api').bundledModules.filter(
      (module) => module.startsWith('src/preview-api/') && !portable.includes(module)
    );
  };

  it.runIf(BUILT)('is what storybook/preview-api adds to the portable entry', () => {
    expect(readPreviewShell()).toEqual(
      expect.arrayContaining([
        'src/preview-api/modules/preview-web/PreviewWeb.tsx',
        'src/preview-api/modules/store/StoryStore.ts',
      ])
    );
  });

  for (const entry of GUARDED_ENTRIES) {
    it.runIf(BUILT && isBuilt(entry))(`is not loaded by ${entry}`, () => {
      const previewShell = readPreviewShell();

      expect(
        readStaticImportClosure(entry).bundledModules.filter((module) =>
          previewShell.includes(module)
        )
      ).toEqual([]);
    });
  }
});

describe('the channel transports', () => {
  const CHANNEL_ENTRY = 'storybook/internal/channels/channel';
  const CHANNEL_BUILT = BUILT && isBuilt(CHANNEL_ENTRY);

  const readChannelTransports = () => {
    const channel = readStaticImportClosure(CHANNEL_ENTRY).bundledModules;
    return readStaticImportClosure('storybook/internal/channels').bundledModules.filter(
      (module) =>
        (module.startsWith('src/channels/') || module.startsWith('src/shared/universal-store/')) &&
        !channel.includes(module)
    );
  };

  it.runIf(CHANNEL_BUILT)('are what storybook/internal/channels adds to its channel entry', () => {
    expect(readChannelTransports()).toEqual(
      expect.arrayContaining([
        'src/channels/postmessage/index.ts',
        'src/channels/websocket/index.ts',
        'src/shared/universal-store/index.ts',
      ])
    );
  });

  for (const entry of GUARDED_ENTRIES) {
    it.runIf(CHANNEL_BUILT && isBuilt(entry))(`are not loaded by ${entry}`, () => {
      const channelTransports = readChannelTransports();

      expect(
        readStaticImportClosure(entry).bundledModules.filter((module) =>
          channelTransports.includes(module)
        )
      ).toEqual([]);
    });
  }
});

describe('the annotations of the Storybook UI', () => {
  const UI_ANNOTATIONS = [
    'src/highlight/preview.ts',
    'src/measure/preview.ts',
    'src/outline/preview.ts',
    'src/shared/open-service/services/docgen/preview.ts',
    'src/shared/open-service/services/story-docs/preview.ts',
  ];

  it.runIf(BUILT)('are loaded by storybook/preview-api', () => {
    expect(readStaticImportClosure('storybook/preview-api').bundledModules).toEqual(
      expect.arrayContaining(UI_ANNOTATIONS)
    );
  });

  for (const entry of GUARDED_ENTRIES) {
    it.runIf(BUILT && isBuilt(entry))(`are not loaded by ${entry}`, () => {
      expect(
        readStaticImportClosure(entry).bundledModules.filter((module) =>
          UI_ANNOTATIONS.includes(module)
        )
      ).toEqual([]);
    });
  }
});

describe('the docs tools', () => {
  const DOCS_TOOLS = 'storybook/internal/docs-tools';
  const REACT_ENTRIES = {
    withDocs: ['@storybook/react/entry-preview-argtypes', '@storybook/react/entry-preview-docs'],
    withoutDocs: ['@storybook/react', '@storybook/react/preview', '@storybook/react/entry-preview'],
  };

  for (const entry of REACT_ENTRIES.withDocs) {
    it.runIf(BUILT && isBuilt(entry))(`are loaded by ${entry}`, () => {
      expect(readStaticImportClosure(entry).importedPackages).toContain(DOCS_TOOLS);
    });
  }

  for (const entry of REACT_ENTRIES.withoutDocs) {
    it.runIf(BUILT && isBuilt(entry))(`are not loaded by ${entry}`, () => {
      expect(readStaticImportClosure(entry).importedPackages).not.toContain(DOCS_TOOLS);
    });
  }
});
