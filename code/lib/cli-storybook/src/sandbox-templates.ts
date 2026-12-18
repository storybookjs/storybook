import type { ConfigFile } from 'storybook/internal/csf-tools';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import { ProjectType } from '../../../core/src/cli/projectTypes.ts';
import { SupportedBuilder } from '../../../core/src/types/modules/builders.ts';

export type TemplateType = Pick<Template, 'inDevelopment' | 'skipTasks' | 'typeCheck'>;
export type AllTemplatesKey = keyof typeof allTemplates;
export type AllTemplatesType = Record<AllTemplatesKey, TemplateType>;

export type SkippableTask =
  | 'smoke-test'
  | 'vitest-integration'
  | 'chromatic'
  | 'e2e-tests'
  | 'e2e-tests-dev'
  | 'bench';

export type TemplateKey =
  | keyof typeof baseTemplates
  | keyof typeof internalTemplates
  | keyof typeof benchTemplates
  | keyof typeof typeScript7Templates;

// Some properties e.g. experimentalTestSyntax are only available in framework specific types for StorybookConfig, therefore we loosen the type here otherwise it would always fail
type LoosenedStorybookConfig = Omit<Partial<StorybookConfigRaw>, 'features'> & {
  features?:
    | (Partial<NonNullable<StorybookConfigRaw['features']>> & Record<string, unknown>)
    | undefined;
};

export type Template = {
  /**
   * Readable name for the template, used for feedback and the status page. Base templates follow
   * `<framework> <"v"version|"Latest"|"Prerelease"> (<"Webpack"|"Vite"|"RsBuild"> |
   * <"JavaScript"|"TypeScript">)`, e.g. `Next.js v15 (Webpack | TypeScript)`. CI job ids are derived
   * from it, so renaming a template renames its jobs.
   */
  name: string;
  /**
   * Script used to generate the base project of a template. The Storybook CLI will then initialize
   * Storybook on top of that template. This is used to generate projects which are pushed to
   * https://github.com/storybookjs/sandboxes
   */
  script: string;
  /** Environment variables to set when running the script. */
  env?: Record<string, unknown>;
  /**
   * Used to assert various things about the generated template. If the template is generated with a
   * different expected framework, it will fail, detecting a possible regression.
   */
  expected: {
    framework: string;
    renderer: string;
    builder: string;
  };

  expectedFailures?: Array<{
    feature: string;
    issues: string[];
  }>;

  unsupportedFeatures?: Array<{
    feature: string;
    issues: string[];
  }>;
  /**
   * Some sandboxes might not work properly in specific tasks temporarily, but we might still want
   * to run the other tasks. Set the ones to skip in this property.
   */
  skipTasks?: SkippableTask[];
  /**
   * Should the sandbox be type checked after build. Not part of skipTasks as the default answer
   * will be 'no', at least initially
   */
  typeCheck?: boolean;
  /**
   * Set this only while developing a newly created framework, to avoid using it in CI. NOTE: Make
   * sure to always add a TODO comment to remove this flag in a subsequent PR.
   */
  inDevelopment?: boolean;
  /**
   * Some sandboxes have partial or total incompatibilities when running with linked dependencies.
   * Set this flag to use --no-link by default (but still support --link for local testing).
   */
  preferNoLink?: boolean;
  /**
   * Some sandboxes might need extra modifications in the initialized Storybook, such as extend
   * main.js, for setting specific feature flags.
   */
  modifications?: {
    skipTemplateStories?: boolean;
    skipMocking?: boolean;
    mainConfig?: LoosenedStorybookConfig | ((config: ConfigFile) => LoosenedStorybookConfig);
    testBuild?: boolean;
    disableDocs?: boolean;
    extraDependencies?: string[];
    extraDevDependencies?: string[];
    removeDependencies?: string[];
    removeDevDependencies?: string[];
    resolutions?: Record<string, string>;
    editAddons?: (addons: string[]) => string[];
    useCsfFactory?: boolean;
    /**
     * Name of a `template/stories_<variant>` fixture folder to link instead of the one derived
     * from this template's key, so a derived template can share its base template's stories.
     */
    storiesVariant?: string;
    tsconfigs?: Record<
      string,
      (tsconfig: { include?: string[]; [key: string]: unknown }) => Record<string, unknown>
    >;
  };
  /** Additional CI steps in case this template has special needs during CI. */
  extraCiSteps?: {
    // Some sandboxes (e.g. Angular) rely on Node 22.22.3 as minimum supported version and threfore it needs enforcing, even if the CI image comes with a different node version.
    ensureMinNodeVersion?: boolean;
  };
  /**
   * Package names or glob patterns exempted from the sandbox `npmMinimalAgeGate`,
   * for templates that deliberately track a prerelease line. The gate still
   * applies to every other dependency, so only the packages named here can be
   * installed fresh.
   *
   * The gate is enforced transitively, so this has to name the whole family of
   * packages published in lockstep with the prerelease, not just the direct
   * dependency. Stable templates should leave this unset, unless a dependency
   * must adopt a compatibility release as soon as a peer it tracks clears the
   * gate.
   */
  minAgeGateExemptions?: string[];
  /** Additional options to pass to the initiate command when initializing Storybook. */
  initOptions?: {
    builder?: SupportedBuilder;
    type?: ProjectType;
    [key: string]: unknown;
  };
  /**
   * Flag to indicate that this template is a secondary template, which is used mainly to test
   * rather specific features. This means the template might be hidden from the Storybook status
   * page or the repro CLI command.
   */
  isInternal?: boolean;
  docgenBaselinesFrom?: string;
};

type BaseTemplates = Template & {
  name: `${string} ${`v${number}` | 'Latest' | 'Prerelease'} (${'Webpack' | 'Vite' | 'RsBuild'} | ${
    | 'JavaScript'
    | 'TypeScript'})`;
};

// TEMPORARY: `storybook init` installs `typescript@^7.1` in React and Svelte projects that have no
// TypeScript or TypeScript 7.0, and the sandboxes' age gate holds back TypeScript 7.1.2, published 17
// December 2026. Remove these exemptions on 24 December 2026, together with the `typescript` entries
// in the root `.yarnrc.yml`. Until then, the published before-storybook sandboxes of these templates
// also preapprove `typescript`.
const TYPESCRIPT_7_1_EXEMPTIONS = ['typescript', '@typescript/typescript-*'];

export const baseTemplates = {
  'nextjs/15-ts': {
    name: 'Next.js v15 (Webpack | TypeScript)',
    script:
      'npx create-next-app@^15.5 {{beforeDir}} --skip-install --eslint --tailwind --app --import-alias="@/*" --src-dir',
    expected: {
      framework: '@storybook/nextjs',
      renderer: '@storybook/react',
      builder: '@storybook/builder-webpack5',
    },
    modifications: {
      useCsfFactory: true,
      mainConfig: {
        features: {
          experimentalRSC: true,
          developmentModeForBuild: true,
          experimentalTestSyntax: true,
        },
      },
      extraDevDependencies: ['server-only', 'prop-types'],
    },
    initOptions: {
      builder: SupportedBuilder.WEBPACK5,
    },
    skipTasks: ['e2e-tests', 'bench', 'vitest-integration'],
  },
  'nextjs/default-ts': {
    name: 'Next.js Latest (Webpack | TypeScript)',
    script:
      'npx create-next-app {{beforeDir}} --skip-install --eslint --tailwind --app --import-alias="@/*" --src-dir',
    expected: {
      framework: '@storybook/nextjs',
      renderer: '@storybook/react',
      builder: '@storybook/builder-webpack5',
    },
    modifications: {
      useCsfFactory: true,
      mainConfig: {
        features: {
          experimentalRSC: true,
          developmentModeForBuild: true,
          experimentalTestSyntax: true,
        },
      },
      extraDevDependencies: ['server-only', 'prop-types'],
    },
    initOptions: {
      builder: SupportedBuilder.WEBPACK5,
    },
    skipTasks: ['bench', 'vitest-integration'],
  },
  'nextjs/prerelease': {
    name: 'Next.js Prerelease (Webpack | TypeScript)',
    script:
      'npx create-next-app@canary {{beforeDir}} --skip-install --eslint --tailwind --app --import-alias="@/*" --src-dir',
    // The point of this template is the canary line, and canaries are published
    // daily. `@next/*` covers the platform binaries, and `eslint-config-next`
    // is pinned to the same canary version by create-next-app.
    //
    // `@tailwindcss/turbopack` is not part of that line — `--tailwind` pulls it in,
    // and it is new enough that `^4` has only ever matched one release. Until it has
    // a second one, every release it makes is the sole candidate and the gate blocks
    // the whole template. Drop this entry once 4.x has some history.
    minAgeGateExemptions: ['next', '@next/*', 'eslint-config-next', '@tailwindcss/turbopack'],
    expected: {
      framework: '@storybook/nextjs',
      renderer: '@storybook/react',
      builder: '@storybook/builder-webpack5',
    },
    modifications: {
      useCsfFactory: true,
      mainConfig: {
        features: {
          experimentalRSC: true,
          developmentModeForBuild: true,
          experimentalTestSyntax: true,
        },
      },
      extraDevDependencies: ['server-only', 'prop-types'],
    },
    initOptions: {
      builder: SupportedBuilder.WEBPACK5,
    },
    skipTasks: ['e2e-tests', 'bench', 'vitest-integration'],
  },
  'nextjs-vite/15-ts': {
    name: 'Next.js v15 (Vite | TypeScript)',
    script:
      'npx create-next-app@^15 {{beforeDir}} --skip-install --eslint --tailwind --app --import-alias="@/*" --src-dir',
    expected: {
      framework: '@storybook/nextjs-vite',
      renderer: '@storybook/react',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      mainConfig: {
        framework: '@storybook/nextjs-vite',
        features: {
          experimentalRSC: true,
          developmentModeForBuild: true,
          experimentalTestSyntax: true,
        },
      },
      extraDevDependencies: ['server-only', 'vite', 'prop-types'],
    },
    skipTasks: ['e2e-tests', 'bench'],
  },
  'nextjs-vite/default-ts': {
    name: 'Next.js Latest (Vite | TypeScript)',
    script:
      'npx create-next-app {{beforeDir}} --skip-install --eslint --no-tailwind --app --import-alias="@/*" --src-dir',
    expected: {
      framework: '@storybook/nextjs-vite',
      renderer: '@storybook/react',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      mainConfig: {
        framework: '@storybook/nextjs-vite',
        features: {
          experimentalRSC: true,
          developmentModeForBuild: true,
          experimentalTestSyntax: true,
        },
      },
      extraDevDependencies: ['server-only', 'vite', 'prop-types'],
    },
    skipTasks: ['bench'],
  },
  'react-vite/default-js': {
    name: 'React Latest (Vite | JavaScript)',
    script: 'npm create vite --yes {{beforeDir}} -- --template react',
    minAgeGateExemptions: TYPESCRIPT_7_1_EXEMPTIONS,
    expected: {
      framework: '@storybook/react-vite',
      renderer: '@storybook/react',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      extraDevDependencies: ['prop-types'],
      mainConfig: {
        features: {
          developmentModeForBuild: true,
          experimentalTestSyntax: true,
        },
      },
    },
    skipTasks: ['e2e-tests', 'bench'],
  },
  'react-vite/default-ts': {
    name: 'React Latest (Vite | TypeScript)',
    script: 'npm create vite --yes {{beforeDir}} -- --template react-ts',
    minAgeGateExemptions: TYPESCRIPT_7_1_EXEMPTIONS,
    expected: {
      framework: '@storybook/react-vite',
      renderer: '@storybook/react',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      // create-vite >= 9.3.3 scaffolds TypeScript 7.0, which Storybook's TS docgen cannot use
      // (TS 7.0 has no compiler API; #37004 supports 7.1+). Keep this pin until docgen supports
      // the TypeScript version that create-vite scaffolds (#36987, #37004). Overwrite the
      // scaffold's own devDependencies range; pinning via devDependencies avoids a conflicting
      // duplicate entry.
      extraDevDependencies: [
        'prop-types',
        '@types/prop-types',
        '@storybook/addon-mcp',
        'typescript@^6',
      ],
      editAddons: (addons) => [...addons, '@storybook/addon-mcp'],
      mainConfig: {
        features: {
          developmentModeForBuild: true,
          experimentalTestSyntax: true,
        },
      },
    },
    skipTasks: ['bench'],
    typeCheck: true,
  },
  'react-vite/prerelease-ts': {
    name: 'React Prerelease (Vite | TypeScript)',
    script: 'npm create vite --yes {{beforeDir}} -- --template react-ts',
    // Canary React is applied after scaffold (extraDependencies / resolutions). The allowlist
    // still has to live on before-storybook so later installs under the 7-day gate can
    // resolve those packages. `@types/react` has no canary dist-tag, so types stay on
    // `@latest`. `scheduler` ships in lockstep with React releases.
    minAgeGateExemptions: ['react', 'react-dom', 'scheduler', ...TYPESCRIPT_7_1_EXEMPTIONS],
    expected: {
      framework: '@storybook/react-vite',
      renderer: '@storybook/react',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      extraDependencies: ['react@canary', 'react-dom@canary'],
      extraDevDependencies: [
        'prop-types',
        '@types/react@latest',
        '@types/react-dom@latest',
        // See `react-vite/default-ts` for why TypeScript is pinned to 6.
        'typescript@^6',
      ],
      resolutions: {
        '@types/react': 'npm:@types/react@latest',
        '@types/react-dom': 'npm:@types/react-dom@latest',
        react: 'npm:react@canary',
        'react-dom': 'npm:react-dom@canary',
      },
      mainConfig: {
        features: {
          developmentModeForBuild: true,
          experimentalTestSyntax: true,
        },
      },
    },
    skipTasks: ['e2e-tests', 'bench'],
  },
  'react-webpack/18-ts': {
    name: 'React Latest (Webpack | TypeScript)',
    script: 'npx create-webpack5-react {{beforeDir}}',
    expected: {
      framework: '@storybook/react-webpack5',
      renderer: '@storybook/react',
      builder: '@storybook/builder-webpack5',
    },
    modifications: {
      useCsfFactory: true,
      extraDevDependencies: ['prop-types'],
      mainConfig: {
        swc: { swcrc: false },
        features: {
          experimentalTestSyntax: true,
        },
      },
    },
    skipTasks: ['e2e-tests', 'bench', 'vitest-integration'],
  },
  'react-webpack/prerelease-ts': {
    name: 'React Prerelease (Webpack | TypeScript)',
    script:
      'npx create-webpack5-react {{beforeDir}} --version-react="canary" --version-react-dom="canary"',
    // create-webpack5-react pins react@canary at scaffold time, so refresh must allow the
    // React canary family or the 7-day gate quarantines them. `@types/react` has no canary
    // dist-tag, so types stay on `@latest`. `scheduler` ships in lockstep with React releases.
    minAgeGateExemptions: ['react', 'react-dom', 'scheduler'],
    expected: {
      framework: '@storybook/react-webpack5',
      renderer: '@storybook/react',
      builder: '@storybook/builder-webpack5',
    },
    modifications: {
      useCsfFactory: true,
      extraDevDependencies: ['prop-types', '@types/react@latest', '@types/react-dom@latest'],
      resolutions: {
        '@types/react': 'npm:@types/react@latest',
        '@types/react-dom': 'npm:@types/react-dom@latest',
      },
      mainConfig: {
        swc: { swcrc: false },
        features: {
          experimentalTestSyntax: true,
        },
      },
    },
    skipTasks: ['e2e-tests', 'bench', 'vitest-integration'],
  },
  'react-rsbuild/default-ts': {
    name: 'React Latest (RsBuild | TypeScript)',
    script: 'npx create-rsbuild -d {{beforeDir}} -t react-ts --tools eslint',
    minAgeGateExemptions: TYPESCRIPT_7_1_EXEMPTIONS,
    expected: {
      framework: 'storybook-react-rsbuild',
      renderer: '@storybook/react',
      builder: 'storybook-builder-rsbuild',
    },
    modifications: {
      extraDevDependencies: ['prop-types'],
      useCsfFactory: true,
      mainConfig: {
        features: {
          experimentalTestSyntax: true,
        },
      },
      skipMocking: true,
    },
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'bench', 'vitest-integration'],
  },
  'solid-vite/default-ts': {
    name: 'SolidJS Latest (Vite | TypeScript)',
    script: 'npx create-solid {{beforeDir}} --vanilla --ts --template=with-vitest',
    expected: {
      framework: 'storybook-solidjs-vite',
      renderer: 'storybook-solidjs-vite',
      builder: '@storybook/builder-vite',
    },
    // init can install a storybook-solidjs-vite prerelease (resolveCommunityFrameworkRelease),
    // whose releases are often younger than the age gate.
    minAgeGateExemptions: ['storybook-solidjs-vite'],
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'bench', 'vitest-integration'],
  },
  'astro-vite/default-ts': {
    name: 'Astro Latest (Vite | TypeScript)',
    script:
      'npx create-astro@latest {{beforeDir}} --template minimal --no-install --no-git --no-ai --skip-houston --yes',
    expected: {
      framework: '@storybook-astro/framework',
      renderer: '@storybook-astro/renderer',
      builder: '@storybook/builder-vite',
    },
    // TODO: remove `inDevelopment` once the nightly sandbox generation has published this template.
    inDevelopment: true,
    // init installs @storybook-astro's `latest` or `next` dist-tag (resolveCommunityFrameworkRelease),
    // and its releases are often younger than the age gate.
    minAgeGateExemptions: ['@storybook-astro/*'],
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'bench', 'vitest-integration', 'chromatic'],
  },
  'tanstack-react-router/default-ts': {
    name: 'TanStack React Router Latest (Vite | TypeScript)',
    script: 'npx @tanstack/cli@latest create {{beforeDir}} --no-install --tailwind --router-only',
    expected: {
      framework: '@storybook/tanstack-react',
      renderer: '@storybook/react',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      extraDevDependencies: ['prop-types'],
      mainConfig: {
        framework: '@storybook/tanstack-react',
        features: {
          experimentalTestSyntax: true,
        },
      },
    },
    skipTasks: ['bench'],
  },
  'tanstack-react-start/default-ts': {
    name: 'TanStack React Start Latest (Vite | TypeScript)',
    script: 'npx @tanstack/cli@latest create {{beforeDir}} --no-install --tailwind',
    expected: {
      framework: '@storybook/tanstack-react',
      renderer: '@storybook/react',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      extraDevDependencies: ['prop-types'],
      mainConfig: {
        framework: '@storybook/tanstack-react',
        features: {
          experimentalTestSyntax: true,
        },
      },
    },
    skipTasks: ['bench'],
  },
  'vue3-vite/default-ts': {
    name: 'Vue v3 (Vite | TypeScript)',
    script: 'npm create vite --yes {{beforeDir}} -- --template vue-ts',
    expected: {
      framework: '@storybook/vue3-vite',
      renderer: '@storybook/vue3',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      extraDevDependencies: ['@storybook/addon-mcp'],
      editAddons: (addons) => [...addons, '@storybook/addon-mcp'],
      useCsfFactory: true,
      mainConfig: {
        features: {
          componentsManifest: true,
        },
      },
    },
    skipTasks: ['bench'],
  },
  'vue3-vite/prerelease-ts': {
    name: 'Vue v3 Prerelease (Vite | TypeScript)',
    script: 'npm create vite --yes {{beforeDir}} -- --template vue-ts',
    // Vue RC pins its runtime packages to the same release. Keep docgen behind the age gate.
    minAgeGateExemptions: [
      'vue',
      '@vue/compiler-*',
      '@vue/runtime-*',
      '@vue/reactivity',
      '@vue/server-renderer',
      '@vue/shared',
    ],
    expected: {
      framework: '@storybook/vue3-vite',
      renderer: '@storybook/vue3',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      extraDependencies: ['vue@rc'],
    },
    skipTasks: ['e2e-tests', 'bench'],
  },
  'vue3-rsbuild/default-ts': {
    name: 'Vue Latest (RsBuild | TypeScript)',
    script: 'npx create-rsbuild -d {{beforeDir}} -t vue-ts --tools eslint',
    expected: {
      framework: 'storybook-vue3-rsbuild',
      renderer: '@storybook/vue3',
      builder: 'storybook-builder-rsbuild',
    },
    modifications: {
      extraDevDependencies: ['storybook-vue3-rsbuild@^3.0.0-beta.1'],
      mainConfig: {
        features: {
          experimentalTestSyntax: true,
        },
      },
      skipMocking: true,
    },
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'bench', 'vitest-integration'],
  },
  // 'nuxt-vite/default-ts': {
  //   name: 'Nuxt v3 (Vite | TypeScript)',
  //   script: 'npx nuxi init --packageManager yarn --gitInit false -M @nuxt/ui {{beforeDir}}',
  //   expected: {
  //     framework: '@storybook-vue/nuxt',
  //     renderer: '@storybook/vue3',
  //     builder: '@storybook/builder-vite',
  //   },
  //   skipTasks: ['e2e-tests', 'bench', 'vitest-integration'],
  // },
  'html-vite/default-ts': {
    name: 'HTML Latest (Vite | TypeScript)',
    script:
      'npm create vite --yes {{beforeDir}} -- --template vanilla-ts && cd {{beforeDir}} && echo "export default {}" > vite.config.js',
    expected: {
      framework: '@storybook/html-vite',
      renderer: '@storybook/html',
      builder: '@storybook/builder-vite',
    },
    skipTasks: ['e2e-tests', 'bench'],
    initOptions: {
      type: ProjectType.HTML,
    },
  },
  'html-rsbuild/default-ts': {
    name: 'HTML Latest (RsBuild | TypeScript)',
    script: 'npx create-rsbuild -d {{beforeDir}} -t vanilla-ts --tools eslint',
    expected: {
      framework: 'storybook-html-rsbuild',
      renderer: '@storybook/html',
      builder: 'storybook-builder-rsbuild',
    },
    modifications: {
      skipMocking: true,
    },
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'bench', 'vitest-integration'],
    initOptions: {
      type: ProjectType.HTML,
    },
  },
  'svelte-vite/default-ts': {
    name: 'Svelte Latest (Vite | TypeScript)',
    script: 'npm create vite --yes {{beforeDir}} -- --template svelte-ts',
    minAgeGateExemptions: TYPESCRIPT_7_1_EXEMPTIONS,
    expected: {
      framework: '@storybook/svelte-vite',
      renderer: '@storybook/svelte',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      mainConfig: { features: { componentsManifest: true } },
    },
    // Remove smoke-test from the list once https://github.com/storybookjs/storybook/issues/19351 is fixed.
    skipTasks: ['smoke-test', 'bench'],
  },
  'svelte-kit/skeleton-ts': {
    name: 'SvelteKit Latest (Vite | TypeScript)',
    script:
      'npx sv@latest create --template minimal --types ts --no-add-ons --no-install {{beforeDir}}',
    expected: {
      framework: '@storybook/sveltekit',
      renderer: '@storybook/svelte',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
    },
    skipTasks: ['e2e-tests', 'bench'],
  },
  'angular-cli/default-ts': {
    name: 'Angular CLI Latest (Webpack | TypeScript)',
    script:
      'npx -p @angular/cli ng new angular-latest --directory {{beforeDir}} --routing=true --minimal=true --style=scss --strict --skip-git --skip-install --package-manager=yarn --ssr',
    preferNoLink: true,
    modifications: {
      // The latest CLI scaffolds Angular 22 but omits @angular/forms and @angular/animations. Match
      // the `^22` major `ng new` uses for the other @angular packages so every @angular/* aligns.
      // Also, Angular 22 needs TypeScript 6 or more recent.
      extraDependencies: ['@angular/forms@^22', '@angular/animations@^22', 'typescript@^6'],
      useCsfFactory: true,
    },
    extraCiSteps: {
      ensureMinNodeVersion: true,
    },
    expected: {
      framework: '@storybook/angular',
      renderer: '@storybook/angular',
      builder: '@storybook/builder-webpack5',
    },
    skipTasks: ['bench', 'vitest-integration'],
    initOptions: { builder: SupportedBuilder.WEBPACK5 },
  },
  'angular-vite/21-ts': {
    name: 'Angular CLI v21 (Vite | TypeScript)',
    script:
      'npx -p @angular/cli@21 ng new angular-v21 --directory {{beforeDir}} --routing=true --minimal=true --style=scss --strict --skip-git --skip-install --package-manager=yarn --ssr',
    modifications: {
      // Match the `^21.2.0` range `ng new` uses for the other @angular packages so every
      // @angular/* resolves to the same patch. An exact pin would leave forms a patch behind core.
      // See `angular-vite/default-ts` for why Compodoc is listed here.
      extraDependencies: ['@angular/forms@^21.2.0', '@compodoc/compodoc'],
      useCsfFactory: true,
    },
    extraCiSteps: {
      ensureMinNodeVersion: true,
    },
    minAgeGateExemptions: ['@analogjs/vite-plugin-angular'],
    expected: {
      framework: '@storybook/angular-vite',
      renderer: '@storybook/angular-vite',
      builder: '@storybook/builder-vite',
    },
    skipTasks: ['bench'],
    initOptions: { builder: SupportedBuilder.VITE },
  },
  'angular-vite/default-ts': {
    name: 'Angular CLI Latest (Vite | TypeScript)',
    script:
      'npx -p @angular/cli ng new angular-latest --directory {{beforeDir}} --routing=true --minimal=true --style=scss --strict --skip-git --skip-install --package-manager=yarn --ssr',
    modifications: {
      // The latest CLI scaffolds Angular 22 but omits @angular/forms. Match the `^22` major
      // `ng new` uses for the other @angular packages so every @angular/* aligns.
      // Also, Angular 22 needs TypeScript 6 or more recent.
      // `@compodoc/compodoc` is no longer installed by `storybook init` for the Vite builder, but
      // the sandbox harness prepends its own `docs:json` Compodoc pass to every Angular sandbox
      // (see `sandbox-parts.ts`), so the sandboxes still have to carry the binary themselves.
      extraDependencies: [
        '@angular/forms@^22',
        '@angular/animations@^22',
        'typescript@^6',
        '@compodoc/compodoc',
      ],
      extraDevDependencies: ['@storybook/addon-mcp'],
      editAddons: (addons) => [...addons, '@storybook/addon-mcp'],
      useCsfFactory: true,
      mainConfig: {
        features: {
          componentsManifest: true,
        },
      },
    },
    extraCiSteps: {
      ensureMinNodeVersion: true,
    },
    minAgeGateExemptions: ['@analogjs/vite-plugin-angular'],
    expected: {
      framework: '@storybook/angular-vite',
      renderer: '@storybook/angular-vite',
      builder: '@storybook/builder-vite',
    },
    skipTasks: ['bench'],
    initOptions: { builder: SupportedBuilder.VITE },
  },
  'lit-vite/default-ts': {
    name: 'Lit Latest (Vite | TypeScript)',
    script:
      'npm create vite --yes {{beforeDir}} -- --template lit-ts && cd {{beforeDir}} && echo "export default {}" > vite.config.js',
    minAgeGateExemptions: ['@wc-toolkit/*'],
    expected: {
      framework: '@storybook/web-components-vite',
      renderer: '@storybook/web-components',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      // The renderer turns the docgen server on by default; the components manifest brings this
      // template into docgen baseline coverage, see `docgenServerTemplates`.
      mainConfig: {
        framework: {
          name: '@storybook/web-components-vite',
          options: {
            customElementsManifest: [
              '../src/stories/renderers/web-components/custom-elements.json',
              '../src/stories/renderers/web-components_lit-vite-default-ts/custom-elements.json',
            ],
          },
        },
        features: {
          componentsManifest: true,
        },
      },
    },
    // Remove smoke-test from the list once https://github.com/storybookjs/storybook/issues/19351 is fixed.
    skipTasks: ['smoke-test', 'e2e-tests', 'bench'],
  },
  'lit-rsbuild/default-ts': {
    name: 'Web Components Latest (RsBuild | TypeScript)',
    script: 'npx create-rsbuild -d {{beforeDir}} -t lit-ts --tools eslint',
    minAgeGateExemptions: ['@wc-toolkit/*'],
    expected: {
      framework: 'storybook-web-components-rsbuild',
      renderer: '@storybook/web-components',
      builder: 'storybook-builder-rsbuild',
    },
    modifications: {
      skipMocking: true,
      // Remove once @rspack/core ships the fix for https://github.com/web-infra-dev/rspack/issues/16695
      resolutions: {
        '@rspack/core': '2.3.1',
      },
    },
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'bench', 'vitest-integration'],
  },
  'preact-vite/default-ts': {
    name: 'Preact Latest (Vite | TypeScript)',
    script: 'npm create vite --yes {{beforeDir}} -- --template preact-ts',
    preferNoLink: true,
    expected: {
      framework: '@storybook/preact-vite',
      renderer: '@storybook/preact',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      // create-vite still scaffolds Preact 10.
      extraDependencies: ['preact-render-to-string', 'preact@^11'],
      resolutions: {
        preact: 'npm:preact@^11',
      },
    },
    skipTasks: ['e2e-tests', 'bench'],
  },
  'preact-vite/10-ts': {
    name: 'Preact v10 (Vite | TypeScript)',
    script: 'npm create vite --yes {{beforeDir}} -- --template preact-ts',
    preferNoLink: true,
    expected: {
      framework: '@storybook/preact-vite',
      renderer: '@storybook/preact',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      extraDependencies: ['preact-render-to-string', 'preact@^10'],
      resolutions: {
        preact: 'npm:preact@^10',
      },
    },
    skipTasks: ['e2e-tests', 'bench'],
  },
  /** This is currently broken, we generate components and stories that do not work */
  // 'qwik-vite/default-ts': {
  //   name: 'Qwik CLI Latest (Vite | TypeScript)',
  //   script: 'npm create qwik playground {{beforeDir}}',
  //   // TODO: The community template does not provide standard stories, which is required for e2e tests. Reenable once it does.
  //   inDevelopment: true,
  //   expected: {
  //     framework: 'storybook-framework-qwik',
  //     renderer: 'storybook-framework-qwik',
  //     builder: 'storybook-framework-qwik',
  //   },
  //   // TODO: The community template does not provide standard stories, which is required for e2e tests.
  //   skipTasks: ['e2e-tests-dev', 'e2e-tests', 'bench', 'vitest-integration', 'chromatic'],
  // },
  'react-native-web-vite/expo-ts': {
    // NOTE: create-expo-app installs React 18.2.0. But yarn portal
    // expects 18.3.1 (dunno why). Therefore to run this in dev you
    // must either:
    //  - edit the sandbox package.json to depend on react 18.3.1, OR
    //  - build/run the sandbox in --no-link mode, which is fine
    //
    // Users & CI won't see this limitation because they are not using
    // yarn portals.
    name: 'React Native Expo Latest (Vite | TypeScript)',
    script: 'npx create-expo-app -y --no-install {{beforeDir}}',
    expected: {
      framework: '@storybook/react-native-web-vite',
      renderer: '@storybook/react',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      useCsfFactory: true,
      // The React renderer's template-stories (e.g. js-argtypes.stories.jsx) import
      // `prop-types`. Every other React-renderer sandbox declares it explicitly via
      // extraDevDependencies; this template was missing it.
      extraDevDependencies: ['prop-types'],
      mainConfig: {
        features: {
          experimentalTestSyntax: true,
        },
      },
    },
    skipTasks: ['bench', 'vitest-integration'],
    initOptions: {
      type: ProjectType.REACT_NATIVE_WEB,
    },
  },
  'react-native-web-vite/rn-cli-ts': {
    name: 'React Native CLI Latest (Vite | TypeScript)',
    script:
      'npx @react-native-community/cli@latest init --skip-install --install-pods=false --directory={{beforeDir}} rnapp',
    // The CLI downloads `@react-native-community/template` during init even with
    // --skip-install; those packages ship in lockstep with each RN release.
    minAgeGateExemptions: ['@react-native-community/*', 'react-native', '@react-native/*'],
    expected: {
      framework: '@storybook/react-native-web-vite',
      renderer: '@storybook/react',
      builder: '@storybook/builder-vite',
    },
    modifications: {
      // The React renderer's template-stories (e.g. js-argtypes.stories.jsx) import
      // `prop-types`. Every other React-renderer sandbox declares it explicitly via
      // extraDevDependencies; this template was missing it.
      extraDevDependencies: ['prop-types'],
    },
    skipTasks: ['e2e-tests', 'bench', 'vitest-integration'],
    initOptions: {
      type: ProjectType.REACT_NATIVE_WEB,
    },
  },
} satisfies Record<string, BaseTemplates>;

/**
 * Internal templates reuse config from other templates and add extra config on top. They must
 * contain an id that starts with 'internal/' and contain "isInternal: true". They will be hidden by
 * default in the Storybook status page.
 */
const internalTemplates = {
  'internal/react18-webpack-babel': {
    name: 'React with Babel Latest (Webpack | TypeScript)',
    script: 'npx create-webpack5-react {{beforeDir}}',
    expected: {
      framework: '@storybook/react-webpack5',
      renderer: '@storybook/react',
      builder: '@storybook/builder-webpack5',
    },
    modifications: {
      useCsfFactory: true,
      extraDevDependencies: ['@storybook/addon-webpack5-compiler-babel', 'prop-types'],
      removeDependencies: ['babel-preset-react-app'],
      resolutions: {
        '@babel/core': '^7',
        '@babel/preset-env': '^7',
        '@babel/preset-react': '^7',
        '@babel/preset-typescript': '^7',
      },
      editAddons: (addons) =>
        [...addons, '@storybook/addon-webpack5-compiler-babel'].filter(
          (a) => a !== '@storybook/addon-webpack5-compiler-swc'
        ),
      mainConfig: {
        swc: { swcrc: false },
        features: {
          experimentalTestSyntax: true,
        },
      },
    },
    isInternal: true,
    skipTasks: ['e2e-tests', 'bench', 'vitest-integration'],
  },
  'internal/server-webpack5': {
    name: 'Server Webpack5',
    script: 'yarn init -y && echo "module.exports = {}" > webpack.config.js',
    expected: {
      framework: '@storybook/server-webpack5',
      renderer: '@storybook/server',
      builder: '@storybook/builder-webpack5',
    },
    isInternal: true,
    skipTasks: ['bench', 'vitest-integration'],
    initOptions: {
      type: ProjectType.SERVER,
    },
  },
} satisfies Record<`internal/${string}`, Template & { isInternal: true }>;

const benchTemplates = {
  'bench/react-vite-default-ts': {
    ...baseTemplates['react-vite/default-ts'],
    name: 'Bench (react-vite/default-ts)',
    isInternal: true,
    modifications: {
      skipTemplateStories: true,
      skipMocking: true,
      // This modifications block replaces the base template's, so the pin must be repeated here.
      // See `react-vite/default-ts` for why TypeScript is pinned to 6.
      extraDevDependencies: ['typescript@^6'],
    },
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'chromatic', 'vitest-integration'],
    typeCheck: false,
  },
  'bench/react-webpack-18-ts': {
    ...baseTemplates['react-webpack/18-ts'],
    name: 'Bench (react-webpack/18-ts)',
    isInternal: true,
    modifications: {
      skipTemplateStories: true,
      skipMocking: true,
    },
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'chromatic', 'vitest-integration'],
  },
  'bench/react-vite-default-ts-nodocs': {
    ...baseTemplates['react-vite/default-ts'],
    name: 'Bench (react-vite/default-ts, no docs)',
    isInternal: true,
    modifications: {
      skipTemplateStories: true,
      disableDocs: true,
      skipMocking: true,
      // This modifications block replaces the base template's, so the pin must be repeated here.
      // See `react-vite/default-ts` for why TypeScript is pinned to 6.
      extraDevDependencies: ['typescript@^6'],
    },
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'chromatic', 'vitest-integration'],
    typeCheck: false,
  },
  'bench/react-vite-default-ts-test-build': {
    ...baseTemplates['react-vite/default-ts'],
    name: 'Bench (react-vite/default-ts, test-build)',
    isInternal: true,
    modifications: {
      skipTemplateStories: true,
      testBuild: true,
      skipMocking: true,
      // This modifications block replaces the base template's, so the pin must be repeated here.
      // See `react-vite/default-ts` for why TypeScript is pinned to 6.
      extraDevDependencies: ['typescript@^6'],
    },
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'vitest-integration'],
    typeCheck: false,
  },
  'bench/react-webpack-18-ts-test-build': {
    ...baseTemplates['react-webpack/18-ts'],
    name: 'Bench (react-webpack/18-ts, test-build)',
    isInternal: true,
    modifications: {
      skipTemplateStories: true,
      testBuild: true,
      skipMocking: true,
    },
    skipTasks: ['e2e-tests', 'e2e-tests-dev', 'vitest-integration'],
  },
} satisfies Record<string, Template & { isInternal: true }>;

const replaceTypeScript6 = (dependencies: string[], replacements: string[]) =>
  dependencies.flatMap((dependency) =>
    dependency === 'typescript@^6' ? replacements : [dependency]
  );

const reactVite = baseTemplates['react-vite/default-ts'];
const angularVite = baseTemplates['angular-vite/default-ts'];
const svelteVite = baseTemplates['svelte-vite/default-ts'];

const typeScript7Templates = {
  'react-vite/typescript-7-ts': {
    ...reactVite,
    name: 'React with TypeScript 7.1 (Vite | TypeScript)',
    modifications: {
      ...reactVite.modifications,
      extraDevDependencies: replaceTypeScript6(reactVite.modifications.extraDevDependencies, [
        'typescript@^7.1',
      ]),
      mainConfig: {
        ...reactVite.modifications.mainConfig,
        features: {
          ...reactVite.modifications.mainConfig.features,
          componentsManifest: true,
          docgenServer: true,
        },
      },
    },
    skipTasks: [...reactVite.skipTasks, 'chromatic'],
    inDevelopment: true,
    isInternal: true,
  },
  'angular-vite/typescript-7-ts': {
    ...angularVite,
    name: 'Angular CLI with TypeScript 7.1 (Vite | TypeScript)',
    minAgeGateExemptions: [...angularVite.minAgeGateExemptions, ...TYPESCRIPT_7_1_EXEMPTIONS],
    modifications: {
      ...angularVite.modifications,
      // Angular's compiler needs TypeScript 6.
      extraDependencies: replaceTypeScript6(angularVite.modifications.extraDependencies, [
        'typescript@^6',
        '@typescript/native@npm:typescript@^7.1',
      ]),
      mainConfig: {
        ...angularVite.modifications.mainConfig,
        features: {
          ...angularVite.modifications.mainConfig.features,
          docgenServer: true,
        },
        typescript: { docgenSpecifier: '@typescript/native' },
      },
    },
    skipTasks: [...angularVite.skipTasks, 'chromatic'],
    inDevelopment: true,
    isInternal: true,
    docgenBaselinesFrom: 'angular-vite/default-ts',
  },
  'svelte-vite/typescript-7-ts': {
    ...svelteVite,
    name: 'Svelte with TypeScript 7.1 (Vite | TypeScript)',
    modifications: {
      ...svelteVite.modifications,
      storiesVariant: 'svelte-vite-default-ts',
      extraDevDependencies: ['typescript@^7.1', '@sveltejs/ts-content-mapper@^0.2.0'],
      tsconfigs: {
        'tsconfig.app.json': (tsconfig) => ({
          ...tsconfig,
          contentMappers: [{ package: '@sveltejs/ts-content-mapper' }],
          include: [...(tsconfig.include ?? []), 'template-stories/**/*'],
        }),
      },
      mainConfig: {
        ...svelteVite.modifications.mainConfig,
        features: { ...svelteVite.modifications.mainConfig.features, docgenServer: true },
      },
    },
    // Published on 11 December 2026, with the version of `svelte2tsx` that the mapper needs.
    minAgeGateExemptions: [
      '@sveltejs/ts-content-mapper',
      '@sveltejs/load-config',
      'svelte2tsx',
      ...TYPESCRIPT_7_1_EXEMPTIONS,
    ],
    skipTasks: [...svelteVite.skipTasks, 'chromatic'],
    inDevelopment: true,
    isInternal: true,
    docgenBaselinesFrom: 'svelte-vite/default-ts',
  },
} satisfies Record<string, Template>;

export const allTemplates: Record<TemplateKey, Template> = {
  ...baseTemplates,
  ...internalTemplates,
  ...benchTemplates,
  ...typeScript7Templates,
};

export const normal: TemplateKey[] = [
  'react-vite/default-ts',
  'angular-cli/default-ts',
  'angular-vite/default-ts',
  'vue3-vite/default-ts',
  // 'nuxt-vite/default-ts', // temporarily disabled because it's broken
  'lit-vite/default-ts',
  'svelte-vite/default-ts',
  'svelte-kit/skeleton-ts',
  'nextjs/default-ts',
  'nextjs-vite/default-ts',
  'bench/react-vite-default-ts',
  'bench/react-webpack-18-ts',
  'bench/react-vite-default-ts-nodocs',
  'bench/react-vite-default-ts-test-build',
  'bench/react-webpack-18-ts-test-build',
  // Disabled in CI: the published storybook-builder-rsbuild imports `babelParser` from
  // `storybook/internal/mocking-utils`, which Storybook 11 removed, so the sandbox cannot be
  // created. Fix: https://github.com/rstackjs/storybook-rsbuild/pull/603
  // Re-enable once storybook-builder-rsbuild releases a version that works with Storybook 11.
  // 'react-rsbuild/default-ts',
  'tanstack-react-router/default-ts',
  'tanstack-react-start/default-ts',
];

export const daily: TemplateKey[] = [
  ...normal,
  'react-webpack/18-ts',
  'nextjs/15-ts',
  'nextjs-vite/15-ts',
  'preact-vite/default-ts',
  'html-vite/default-ts',
  'solid-vite/default-ts',
  'astro-vite/default-ts',
  // Disabled in CI: the published storybook-builder-rsbuild imports `babelParser` from
  // `storybook/internal/mocking-utils`, which Storybook 11 removed, so the sandbox cannot be
  // created. Fix: https://github.com/rstackjs/storybook-rsbuild/pull/603
  // Re-enable once storybook-builder-rsbuild releases a version that works with Storybook 11.
  // 'vue3-rsbuild/default-ts',
  'angular-vite/21-ts',
  'react-vite/typescript-7-ts',
  'angular-vite/typescript-7-ts',
  'svelte-vite/typescript-7-ts',
  'react-vite/default-js',
  'react-vite/prerelease-ts',
  'react-webpack/prerelease-ts',
  'vue3-vite/prerelease-ts',
  'nextjs/prerelease',
  // 'qwik-vite/default-ts',
  'preact-vite/10-ts',
  'internal/react18-webpack-babel',
  'react-native-web-vite/expo-ts',
  // Disabled in CI: the published storybook-builder-rsbuild imports `babelParser` from
  // `storybook/internal/mocking-utils`, which Storybook 11 removed, so the sandbox cannot be
  // created. Fix: https://github.com/rstackjs/storybook-rsbuild/pull/603
  // Re-enable once storybook-builder-rsbuild releases a version that works with Storybook 11.
  // 'lit-rsbuild/default-ts',
  // 'html-rsbuild/default-ts',
  // 'react-native-web-vite/rn-cli-ts',
];

// Templates whose `mainConfig` is a function of the generated `ConfigFile`, so its features cannot be
// read without running the sandbox generator. A new function-form template throws below instead of
// silently dropping out of docgen baseline coverage.
export const enablesDocgenServer = (key: string, template: Template): boolean => {
  const { mainConfig } = template.modifications ?? {};
  if (typeof mainConfig === 'function') {
    // eslint-disable-next-line local-rules/no-uncategorized-errors
    throw new Error(
      `Template "${key}" declares mainConfig as a function, whose features cannot be read here. ` +
        'Move componentsManifest into the object form to opt into docgen baseline coverage.'
    );
  }
  const features = mainConfig?.features;
  const supported =
    template.expected.renderer === '@storybook/react' ||
    template.expected.renderer === '@storybook/vue3' ||
    template.expected.renderer === '@storybook/web-components' ||
    template.expected.renderer === '@storybook/svelte' ||
    template.expected.framework === '@storybook/angular-vite';
  return supported && features?.componentsManifest === true && features.docgenServer !== false;
};

export const docgenServerTemplates = (): TemplateKey[] =>
  (Object.entries(allTemplates) as [TemplateKey, Template][])
    .filter(([key, template]) => enablesDocgenServer(key, template))
    .map(([key]) => key);
