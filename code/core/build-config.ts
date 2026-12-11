import path from 'node:path';

import { normalize } from 'pathe';
import { x as exec } from 'tinyexec';

import type { BuildEntries } from '../../scripts/build/utils/entry-utils.ts';
import { convertCommonJsNamespaceDeclaration } from '../../scripts/build/utils/generate-types-rolldown.ts';

import { retargetEmotionTypeQueries } from './scripts/retarget-emotion-type-queries.ts';

const config: BuildEntries = {
  extraOutputs: {
    // SB12: Remove this override, restore './theming' to the create entry's exportEntries, and rebuild.
    // Remove the legacy-browser contract tests and manager alias, and update the migration guidance.
    // Addons must import Emotion helpers from 'storybook/theming/emotion'.
    './theming': {
      types: './dist/theming/create.d.ts',
      browser: {
        code: './src/theming/emotion.ts',
        default: './dist/theming/emotion.js',
      },
      code: './src/theming/create.ts',
      default: './dist/theming/create.js',
    },
  },
  // storybook/test inlines the types of the test libraries it bundles, so they need not be installed.
  transformDependencyDeclaration({ id, code }) {
    const posixId = normalize(id);
    if (posixId.includes('/node_modules/@testing-library/jest-dom/')) {
      return convertCommonJsNamespaceDeclaration(id, code);
    }
    if (posixId.includes('/node_modules/@vitest/expect/')) {
      // These declarations use Chai's global types (`Chai.Assertion`, ...), from `@types/chai`. The
      // public types of storybook/test don't expose them (see `test/expect.ts`), but the declarations
      // they inline mention them. A module-local `Chai` namespace satisfies those mentions without
      // requiring `@types/chai` or declaring globals in the user's project.
      const chaiTypes = [...new Set(code.match(/(?<=\bChai\.)\w+/g))];
      // The members are untyped, e.g. of the experimental `this.assertion` in custom matchers.
      const stubs = chaiTypes.map((name) => `  interface ${name} { [key: string]: any }`);
      return `${code}\ndeclare namespace Chai {\n${stubs.join('\n')}\n}\n`;
    }
    return null;
  },
  transformEmittedDeclarations({ emitDir, packageName }) {
    retargetEmotionTypeQueries(emitDir, `${packageName}/theming/emotion`);
  },
  prebuild: async (cwd) => {
    await exec(
      process.execPath,
      [path.join(import.meta.dirname, 'scripts', 'generate-source-files.ts')],
      {
        nodeOptions: {
          cwd,
          env: {
            ...process.env,
            NODE_ENV: 'production',
            FORCE_COLOR: '1',
          },
          stdio: 'inherit',
        },
        throwOnError: true,
      }
    );
  },
  entries: {
    node: [
      {
        exportEntries: ['./internal/node-logger'],
        entryPoint: './src/node-logger/index.ts',
      },
      {
        exportEntries: ['./internal/server-errors'],
        entryPoint: './src/server-errors.ts',
      },
      {
        exportEntries: ['./internal/core-server'],
        entryPoint: './src/core-server/index.ts',
      },
      {
        entryPoint: './src/core-server/presets/common-preset.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/oxc-parser'],
        entryPoint: './src/oxc-parser/index.ts',
      },
      {
        entryPoint: './src/oxc-parser/worker.ts',
        dts: false,
      },
      {
        // Long-lived worker that runs docgen extraction off the main thread. Exposed as an internal
        // export so docgen-worker-client.ts resolves it via the package map (import.meta.resolve)
        // rather than a hard-coded dist path, keeping strict package managers (pnpm) happy.
        exportEntries: ['./internal/docgen-worker'],
        entryPoint: './src/shared/open-service/services/docgen/worker/docgen-worker.ts',
        dts: false,
      },
      {
        entryPoint: './src/core-server/presets/common-override-preset.ts',
        exportEntries: ['./internal/core-server/presets/common-override-preset'],
        dts: false,
      },
      {
        exportEntries: ['./internal/telemetry/sender'],
        entryPoint: './src/telemetry/sender.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/telemetry'],
        entryPoint: './src/telemetry/index.ts',
      },
      {
        exportEntries: ['./internal/csf-tools'],
        entryPoint: './src/csf-tools/index.ts',
      },
      {
        exportEntries: ['./internal/bin/dispatcher'],
        entryPoint: './src/bin/dispatcher.ts',
        dts: false,
      },
      {
        entryPoint: './src/bin/core.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/bin/loader'],
        entryPoint: './src/bin/loader.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/common'],
        entryPoint: './src/common/index.ts',
      },
      {
        exportEntries: ['./internal/component-meta'],
        entryPoint: './src/component-meta/index.ts',
      },
      {
        entryPoint: './src/cli/index.ts',
        exportEntries: ['./internal/cli'],
      },
      {
        exportEntries: ['./internal/mocking-utils'],
        entryPoint: './src/mocking-utils/index.ts',
      },
      {
        exportEntries: ['./internal/tools'],
        entryPoint: './src/cli/tools/sdk/index.ts',
      },
      {
        exportEntries: ['./internal/tools/child-host'],
        entryPoint: './src/cli/tools/sdk/child-host.ts',
      },
    ],
    browser: [
      {
        exportEntries: ['./internal/client-logger'],
        entryPoint: './src/client-logger/index.ts',
      },
      {
        exportEntries: ['./internal/instrumenter'],
        entryPoint: './src/instrumenter/index.ts',
      },
      {
        exportEntries: ['./test'],
        entryPoint: './src/test/index.ts',
      },
      {
        exportEntries: ['./internal/test/spy'],
        entryPoint: './src/test/spy.ts',
      },
      {
        exportEntries: ['./internal/test/dom'],
        entryPoint: './src/test/dom.ts',
      },
      {
        exportEntries: ['./internal/test/user-event'],
        entryPoint: './src/test/user-event.ts',
      },
      {
        exportEntries: ['./internal/test/testing-library'],
        entryPoint: './src/test/testing-library.ts',
      },
      {
        exportEntries: ['./internal/test/jest-dom'],
        entryPoint: './src/test/jest-dom.ts',
      },
      {
        exportEntries: ['./internal/test/load-testing-library'],
        entryPoint: './src/test/load-testing-library.ts',
      },
      {
        exportEntries: ['./preview-api', './internal/preview-api'],
        entryPoint: './src/preview-api/index.ts',
      },
      {
        exportEntries: ['./internal/preview-api/portable'],
        entryPoint: './src/preview-api/portable.ts',
      },
      {
        exportEntries: ['./highlight'],
        entryPoint: './src/highlight/index.ts',
      },
      {
        exportEntries: ['./actions'],
        entryPoint: './src/actions/index.ts',
      },
      {
        exportEntries: ['./actions/decorator'],
        entryPoint: './src/actions/decorator.ts',
      },
      {
        exportEntries: ['./backgrounds'],
        entryPoint: './src/backgrounds/index.ts',
      },
      {
        exportEntries: ['./viewport'],
        entryPoint: './src/viewport/index.ts',
      },
      {
        exportEntries: ['./internal/preview/globals'],
        entryPoint: './src/preview/globals.ts',
      },
      {
        exportEntries: ['./internal/csf'],
        entryPoint: './src/csf/index.ts',
      },
      {
        exportEntries: ['./internal/csf/preview-annotations'],
        entryPoint: './src/csf/preview-annotations.ts',
      },
      {
        exportEntries: ['./internal/csf/csf-utils'],
        entryPoint: './src/csf/csf-utils.ts',
      },
      {
        exportEntries: ['./internal/manager-errors'],
        entryPoint: './src/manager-errors.ts',
      },
      {
        exportEntries: ['./internal/preview-errors'],
        entryPoint: './src/preview-errors.ts',
      },
      {
        exportEntries: ['./internal/manager/globals'],
        entryPoint: './src/manager/globals.ts',
      },
      {
        exportEntries: ['./internal/manager/manager-stores'],
        entryPoint: './src/manager/manager-stores.ts',
      },
      {
        entryPoint: './src/core-server/presets/common-manager.ts',
        dts: false,
      },
      {
        exportEntries: ['./theming/create'],
        entryPoint: './src/theming/create.ts',
      },
      {
        exportEntries: ['./theming/emotion'],
        entryPoint: './src/theming/emotion.ts',
      },
      {
        exportEntries: ['./internal/components'],
        entryPoint: './src/components/index.ts',
      },
      {
        exportEntries: ['./manager-api'],
        entryPoint: './src/manager-api/index.ts',
      },
      {
        exportEntries: ['./internal/router'],
        entryPoint: './src/router/index.ts',
      },
      {
        exportEntries: ['./internal/docs-tools'],
        entryPoint: './src/docs-tools/index.ts',
      },
      {
        exportEntries: ['./internal/docs-tools/snippets'],
        entryPoint: './src/docs-tools/snippets.ts',
      },
      {
        exportEntries: ['./internal/core-events'],
        entryPoint: './src/core-events/index.ts',
      },
      {
        exportEntries: ['./internal/channels'],
        entryPoint: './src/channels/index.ts',
      },
      {
        exportEntries: ['./internal/channels/channel-slot'],
        entryPoint: './src/channels/channel-slot.ts',
      },
      {
        exportEntries: ['./internal/types'],
        entryPoint: './src/types/index.ts',
      },
      {
        exportEntries: ['./open-service'],
        entryPoint: './src/shared/open-service/index.ts',
      },
      {
        // Dependency-light docs toolset surface bundled into `@storybook/mcp`'s dist (core is a
        // dev dependency there), replacing that package's own manifest-formatter copies. Portable:
        // its d.ts is one flat self-contained file so that consumer can inline it through standard
        // resolution; guarded by `portable-dist.test.ts` next to the entry source.
        exportEntries: ['./internal/toolsets-docs'],
        entryPoint: './src/shared/open-service/toolsets/docs/public.ts',
        portable: { external: ['valibot'] },
      },
      {
        // Pure skill-content builders shared by the skills CLI and addon-mcp so both consumers render
        // the same instruction documents. Not portable: consumers resolve core normally.
        exportEntries: ['./internal/skills'],
        entryPoint: './src/cli/skills/content/index.ts',
      },
    ],
    runtime: [
      {
        exportEntries: ['./internal/preview/runtime'],
        entryPoint: './src/preview/runtime.ts',
        dts: false,
        chunkedRuntime: true,
      },
      {
        exportEntries: ['./internal/manager/globals-runtime'],
        entryPoint: './src/manager/globals-runtime.ts',
        dts: false,
        chunkedRuntime: true,
      },
      /**
       * It is required to be a runtime entry point, because it is used to inject the mocker runtime
       * into the preview iframe in builder-vite and builder-webpack5. To guarantee that the mocker
       * runtime is transpiled correctly, code splitting needs to be disabled for this entry point.
       */
      {
        exportEntries: ['./internal/mocking-utils/mocker-runtime'],
        entryPoint: './src/mocking-utils/mocker-runtime.js',
        dts: false,
      },
    ],
    globalizedRuntime: [
      {
        entryPoint: './src/manager/runtime.tsx',
        dts: false,
      },
    ],
  },
};

export default config;
