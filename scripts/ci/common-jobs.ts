import { globSync, statSync } from 'node:fs';
import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { join } from 'path/posix';

import { isGlobalInput } from './global-inputs.ts';
import { LINUX_ROOT_DIR, WINDOWS_ROOT_DIR, WORKING_DIR } from './utils/constants.ts';
import {
  NODE_MODULES_CACHE_KEY,
  NODE_MODULES_CACHE_PATHS,
  PACKED_NODE_MODULES_ARCHIVE,
  artifact,
  cache,
  compileStep,
  git,
  node,
  npm,
  pnpm,
  server,
  testResults,
  verdaccio,
  workflow,
  workspace,
} from './utils/helpers.ts';
import { isLockfileChanged, isTrustedAuthor } from './utils/runtime.ts';
import { type JobOrNoOpJob, defineJob, defineNoOpJob } from './utils/types.ts';
import { getWorkspaceDirs } from './utils/workspace.ts';

const codeDir = new URL('../../code/', import.meta.url);
const packageDirs = ['*/src', '*/*/src'].flatMap((pattern) =>
  globSync(pattern, { cwd: fileURLToPath(codeDir), exclude: ['node_modules/**'] })
    .map((dir) => dir.split(sep).join('/'))
    .filter((dir) => statSync(new URL(dir, codeDir)).isDirectory())
    .sort((a, b) => (a.replaceAll('/', '\0') < b.replaceAll('/', '\0') ? -1 : 1))
);

/**
 * Saving stays gated on a trusted author so a fork PR cannot put a tree where the next run will
 * find it.
 */
const installWithCache = () => [
  cache.attach([NODE_MODULES_CACHE_KEY()]),
  pnpm.install(),
  ...(isTrustedAuthor() ? [cache.persist(NODE_MODULES_CACHE_PATHS, NODE_MODULES_CACHE_KEY())] : []),
];

const packageNodeModules = getWorkspaceDirs()
  .filter((dir) => dir !== 'code' && dir !== 'scripts')
  .map((dir) => `${WORKING_DIR}/${dir}/node_modules`);

export const build_linux = defineJob('Build (linux)', () => ({
  executor: {
    name: 'sb_node_22_classic',
    class: 'xlarge',
  },
  steps: [
    git.checkout(),
    pnpm.enable(),
    ...installWithCache(),
    // `pnpm dedupe` also moves dependencies to newer versions once they pass the release-age gate,
    // so the check would fail on an unchanged lockfile.
    ...(isLockfileChanged() ? [pnpm.dedupeCheck()] : []),
    workspace.pack(
      [
        // Downstream jobs take their dependencies from the workspace, because
        // only trusted authors save the node_modules cache.
        `${WORKING_DIR}/node_modules`,
        `${WORKING_DIR}/code/node_modules`,
        `${WORKING_DIR}/scripts/node_modules`,
      ],
      packageNodeModules
    ),
    compileStep(),
    verdaccio.publish(),
    git.check(),
    artifact.persist(`code/bench/esbuild-metafiles`, 'bench'),
    workspace.awaitPack(),
    workspace.persist([
      PACKED_NODE_MODULES_ARCHIVE,
      ...packageDirs.map((p) => `${WORKING_DIR}/code/${p.replace('src', 'dist')}`),
      `${WORKING_DIR}/.verdaccio-cache`,
      `${WORKING_DIR}/code/bench`,
    ]),
  ],
}));

export const fmt = defineJob('Format check', () => ({
  executor: {
    name: 'sb_node_22_classic',
    class: 'xlarge',
  },
  steps: [
    git.checkout(),
    pnpm.enable(),
    ...installWithCache(),
    {
      run: {
        name: 'Format check',
        command: 'pnpm fmt:check',
      },
    },
    {
      run: {
        name: 'Docs check',
        command: 'pnpm docs:check',
      },
    },
    ...workflow.cancelOnFailure(),
  ],
}));

/**
 * Checks that the monorepo installs and compiles on Windows (daily and `ci:windows` only).
 */
export const build_windows = defineJob('Build (windows)', () => ({
  executor: {
    name: 'win/default',
    size: 'xlarge',
    shell: 'bash.exe',
  },
  steps: [
    git.checkout({ forceHttps: true }),
    node.installOnWindows(),
    pnpm.enable(),
    // No cache, because pnpm links packages on Windows with junctions the cache may not restore.
    pnpm.install(),
    compileStep(),
    git.check(),
  ],
}));

export const commonJobsNoOpJob = defineNoOpJob('Common Jobs', [build_linux]);

export const storybookChromatic = defineJob(
  'Local storybook & chromatic',
  () => ({
    executor: {
      name: 'sb_node_22_classic',
      class: 'medium+',
    },
    steps: [
      ...workflow.restoreLinux({ shallow: false }),
      {
        run: {
          name: 'Build internal storybook',
          command: 'pnpm storybook:ui:build',
          working_directory: 'code',
        },
      },
      {
        run: {
          name: 'Run Chromatic',
          command: 'pnpm storybook:ui:chromatic',
          working_directory: 'code',
        },
      },
    ],
  }),
  [commonJobsNoOpJob]
);

export const internalStorybookE2e = defineJob(
  'Internal storybook E2E',
  () => ({
    executor: {
      name: 'sb_playwright',
      // The tools-attach.spec.ts CLIs build every manifest next to the dev server; OOMs on medium+.
      class: 'large',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'Run internal Storybook',
          working_directory: 'code',
          background: true,
          command: 'pnpm storybook:ui',
        },
      },
      server.wait(['6006']),
      {
        run: {
          name: 'Run internal Storybook E2E tests',
          command: 'pnpm task e2e-tests-internal --no-link -s e2e-tests-internal --junit',
        },
      },
      artifact.persist(join(LINUX_ROOT_DIR, WORKING_DIR, 'test-results'), 'test-results'),
      artifact.persist(
        join(LINUX_ROOT_DIR, WORKING_DIR, 'code', 'playwright-results'),
        'playwright-results'
      ),
      testResults.persist(join(LINUX_ROOT_DIR, WORKING_DIR, 'test-results')),
    ],
  }),
  [commonJobsNoOpJob]
);

export const internalStorybookBuildE2e = defineJob(
  'Internal storybook build E2E',
  () => ({
    executor: {
      name: 'sb_playwright',
      class: 'medium+',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'Build internal storybook',
          working_directory: 'code',
          command: 'pnpm storybook:ui:build',
        },
      },
      {
        run: {
          name: 'Serve internal storybook static build',
          working_directory: 'code',
          background: true,
          command: 'pnpm exec http-server storybook-static --port 6006 -s',
        },
      },
      server.wait(['6006']),
      {
        run: {
          name: 'Run internal Storybook static E2E tests',
          command:
            'STORYBOOK_TYPE=static pnpm task e2e-tests-internal --no-link -s e2e-tests-internal --junit',
        },
      },
      artifact.persist(join(LINUX_ROOT_DIR, WORKING_DIR, 'test-results'), 'test-results'),
      artifact.persist(
        join(LINUX_ROOT_DIR, WORKING_DIR, 'code', 'playwright-results'),
        'playwright-results'
      ),
      testResults.persist(join(LINUX_ROOT_DIR, WORKING_DIR, 'test-results')),
    ],
  }),
  [commonJobsNoOpJob]
);

export const check = defineJob(
  'TypeScript validation',
  () => ({
    // xlarge because each of the 4 concurrent native-tsc processes in the
    // check task is itself multi-threaded (~4 threads), so throughput still
    // wants the full 8 vCPUs; roughly cost-neutral vs the previous serial run
    // on medium+ and much faster feedback for the cancel-on-failure gate.
    executor: {
      name: 'sb_node_22_classic',
      class: 'xlarge',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'TypeCheck code',
          working_directory: `code`,
          command: 'pnpm task --task check --no-link',
        },
      },
      {
        run: {
          name: 'TypeCheck scripts',
          working_directory: `scripts`,
          command: 'pnpm check',
        },
      },
      ...workflow.cancelOnFailure(),
    ],
  }),
  [commonJobsNoOpJob]
);

export const lint = defineJob(
  'ESLint',
  () => ({
    executor: {
      name: 'sb_node_22_classic',
      class: 'large',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'Lint code JS',
          working_directory: `code`,
          command: 'pnpm lint:js',
        },
      },
      {
        run: {
          name: 'Lint scripts',
          working_directory: `scripts`,
          command: 'pnpm lint',
        },
      },
    ],
  }),
  [commonJobsNoOpJob]
);

export const knip = defineJob(
  'Knip validation',
  () => ({
    executor: {
      name: 'sb_node_22_classic',
      class: 'medium',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'Run Knip',
          working_directory: `code`,
          command: 'pnpm knip --no-exit-code',
        },
      },
    ],
  }),
  [commonJobsNoOpJob]
);

/**
 * Builds a sandbox from scratch in the smoke job. Unlike the daily create jobs,
 * the smoke job has no workspace restore and no saved task state, so
 * `--start-from=auto` silently runs full sandbox creation (create → install →
 * init), and init under `--yes` auto-installs Playwright Chromium via the
 * vitest addon. Match the create jobs' guard (scripts/ci/sandboxes.ts): skip
 * that installation, and pass `--debug` so `exec.ts` relays child output
 * instead of piping it away. Piped output lets any slow init phase trip
 * CircleCI's 10-min no-output deadline invisibly.
 */
const smokeSandboxBuildStep = (template: string, label: string) => ({
  run: {
    name: `Build ${label} sandbox`,
    command: `pnpm task build --template ${template} --start-from=auto --no-link --debug`,
    environment: {
      STORYBOOK_CLI_SKIP_PLAYWRIGHT_INSTALLATION: '1',
    },
  },
});

/**
 * One job, not a second sandbox matrix. The generated sandbox workflow is a job
 * per template, so Node 26 only runs the unit suite plus one Vite build and one
 * Webpack build. It installs on its own: the shared node_modules cache is keyed
 * on `.nvmrc`, which is still Node 22.
 */
export const node26Smoke = defineJob('Node 26 smoke', () => ({
  executor: {
    name: 'sb_node_26',
    class: 'xlarge',
  },
  steps: [
    git.checkout(),
    {
      run: {
        name: 'Install npm 12',
        command: ['node --version', 'sudo npm install -g npm@12', 'npm --version'].join('\n'),
      },
    },
    pnpm.enable(),
    pnpm.install(),
    compileStep(),
    {
      run: {
        name: 'Run unit tests',
        // storybook-ui is the browser story project. The linux unit job never
        // runs it; stories have their own Playwright job. The scripts tests run
        // `main.ts` under plain Node with `--experimental-transform-types`, a
        // flag Node 26 dropped, so they keep running on the default-Node jobs.
        command: "pnpm test --project '!storybook-ui' --project '!scripts'",
      },
    },
    smokeSandboxBuildStep('react-vite/default-ts', 'React Vite'),
    smokeSandboxBuildStep('react-webpack/18-ts', 'React Webpack'),
  ],
}));

const UNIT_TEST_REPORTERS =
  '--reporter=junit --reporter=default --outputFile=./test-results/junit.xml';

export const testsUnit_linux = defineJob(
  'Tests (linux)',
  () => ({
    executor: {
      name: 'sb_node_22_classic',
      class: 'large',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'Run tests',
          command: [
            'TEST_FILES=$(circleci tests glob "code/**/*.{test,spec,test-d}.{ts,tsx,js,jsx,cjs}" "scripts/**/*.{test,spec}.{ts,tsx,js,jsx,cjs}" | sed "/e2e-sandbox\\//d" | sed "/e2e-internal\\//d" | sed "/node_modules\\//d")',
            `echo "$TEST_FILES" | circleci tests run --command="xargs pnpm test ${UNIT_TEST_REPORTERS}"`,
          ].join('\n'),
        },
      },
      testResults.persist(`test-results`),

      git.check(),
      ...workflow.cancelOnFailure(),
    ],
  }),
  [commonJobsNoOpJob]
);

const CHANGED_FILES_PATH = '/tmp/changed-files.txt';

const VITEST_RELATED = `pnpm exec vitest related --run --project '!storybook-ui' ${UNIT_TEST_REPORTERS} $(cat ${CHANGED_FILES_PATH})`;

const writeChangedFiles = (changedFiles: readonly string[]) => ({
  run: {
    name: 'Write changed files',
    environment: { CHANGED_FILES: changedFiles.join('\n') },
    command: `printf '%s\\n' "$CHANGED_FILES" > ${CHANGED_FILES_PATH}`,
  },
});

/**
 * The agent tooling lives in pnpm projects of their own, so the root install leaves their
 * dependencies out. `scripts/eval` lists no tests: they mock its two dependencies and run with the
 * root suite.
 */
export const AGENT_TOOLING: readonly { dir: string; test?: string }[] = [
  { dir: 'ecosystem-qa', test: 'pnpm test' },
  { dir: 'agent-eval', test: 'pnpm test:run' },
  { dir: 'scripts/eval' },
];

/**
 * The one job that installs the agent tooling, for the type checks and unit tests that need its
 * dependencies. They also read files outside their own directory, which resolve their imports from
 * the root install.
 */
export const agentTooling = defineJob(
  'Agent tooling',
  () => ({
    executor: {
      name: 'sb_node_22_classic',
      class: 'medium+',
    },
    steps: [
      ...workflow.restoreLinux(),
      ...AGENT_TOOLING.flatMap(({ dir, test }) => [
        {
          run: {
            name: `Install ${dir}`,
            working_directory: dir,
            command: 'pnpm install --frozen-lockfile',
          },
        },
        {
          run: {
            name: `TypeCheck ${dir}`,
            working_directory: dir,
            command: 'pnpm typecheck',
          },
        },
        ...(test
          ? [
              {
                run: {
                  name: `Test ${dir}`,
                  working_directory: dir,
                  // Docker executors report the host's CPU count, so Vitest would start far more
                  // workers than the 3 vCPUs of this resource class.
                  command: `${test} --maxWorkers=3 ${UNIT_TEST_REPORTERS}`,
                },
              },
              testResults.persist(`${dir}/test-results`),
            ]
          : []),
      ]),

      git.check(),
      ...workflow.cancelOnFailure(),
    ],
  }),
  [commonJobsNoOpJob]
);

/**
 * Typecheck only the projects Nx considers affected by `changedFiles`. The restored workspace
 * already holds every compiled package, so the `compile` dependencies are skipped.
 */
export const defineAffectedCheck = (changedFiles: readonly string[]) =>
  defineJob(
    'TypeScript validation (affected)',
    () => ({
      executor: {
        name: 'sb_node_22_classic',
        class: 'xlarge',
      },
      steps: [
        ...workflow.restoreLinux(),
        writeChangedFiles(changedFiles),
        {
          run: {
            name: 'TypeCheck affected projects',
            // With Nx Cloud on, CI logs show only a cloud link per task instead of the type errors.
            environment: { NX_NO_CLOUD: 'true' },
            command: `pnpm exec nx affected -t check --exclude-task-dependencies --parallel=4 --stdin < ${CHANGED_FILES_PATH}`,
          },
        },
        ...workflow.cancelOnFailure(),
      ],
    }),
    [commonJobsNoOpJob]
  );

const LINT_CONFIG = /(^|\/)\.oxlintrc\.json$/;
const FORMAT_CONFIG = /(^|\/)\.oxfmtrc\.json$/;
const DOCS_CHECK_INPUTS = /^(docs|scripts\/docs)\//;

/**
 * Run `command` with the changed files under `dir` as arguments, relative to `dir`, because oxlint
 * rejects paths outside its working directory. Nothing runs when no changed file is under `dir`.
 */
const runOnChangedFiles = (
  name: string,
  dir: string,
  changedFiles: readonly string[],
  command: string
) => {
  const files = dir
    ? changedFiles
        .filter((file) => file.startsWith(`${dir}/`))
        .map((file) => file.slice(dir.length + 1))
    : changedFiles;

  return files.length === 0
    ? []
    : [
        {
          run: {
            name,
            ...(dir ? { working_directory: dir } : {}),
            environment: { FILES: files.join('\n') },
            command: `printf '%s\\n' "$FILES" | tr '\\n' '\\0' | xargs -0 ${command}`,
          },
        },
      ];
};

/**
 * Format-check and lint only the changed files. Both tools work per file, and the lint rules that
 * read other files are warnings, which `--quiet` drops. A config or global input change checks
 * everything. A docs or docs checker change also runs `pnpm docs:check`.
 */
export const defineAffectedLintAndFormat = (changedFiles: readonly string[]) => {
  const checkAll = (config: RegExp) =>
    changedFiles.some((file) => isGlobalInput(file) || config.test(file));

  return defineJob(
    'Lint and format (affected)',
    () => ({
      executor: {
        name: 'sb_node_22_classic',
        class: 'medium',
      },
      steps: [
        ...workflow.restoreLinux(),
        ...(checkAll(FORMAT_CONFIG)
          ? [{ run: { name: 'Format check', command: 'pnpm fmt:check' } }]
          : runOnChangedFiles(
              'Format check changed files',
              '',
              changedFiles,
              'pnpm exec oxfmt --check --no-error-on-unmatched-pattern'
            )),
        ...(checkAll(LINT_CONFIG)
          ? [
              { run: { name: 'Lint code JS', working_directory: 'code', command: 'pnpm lint:js' } },
              { run: { name: 'Lint scripts', working_directory: 'scripts', command: 'pnpm lint' } },
            ]
          : ['code', 'scripts'].flatMap((dir) =>
              runOnChangedFiles(
                `Lint changed ${dir} files`,
                dir,
                changedFiles,
                'pnpm lint:js:cmd --quiet'
              )
            )),
        ...(checkAll(DOCS_CHECK_INPUTS)
          ? [{ run: { name: 'Docs check', command: 'pnpm docs:check' } }]
          : []),
        ...workflow.cancelOnFailure(),
      ],
    }),
    [commonJobsNoOpJob]
  );
};

/** Run the unit tests whose imports reach `changedFiles`. */
export const defineAffectedUnitTests = (changedFiles: readonly string[]) =>
  defineJob(
    'Tests (linux, affected)',
    () => ({
      executor: {
        name: 'sb_node_22_classic',
        class: 'large',
      },
      steps: [
        ...workflow.restoreLinux(),
        writeChangedFiles(changedFiles),
        {
          run: {
            name: 'Run affected tests',
            command: `NODE_OPTIONS=--max_old_space_size=4096 ${VITEST_RELATED}`,
          },
        },
        testResults.persist(`test-results`),

        git.check(),
        ...workflow.cancelOnFailure(),
      ],
    }),
    [commonJobsNoOpJob]
  );

export const testsStories_linux = defineJob(
  'Tests stories (linux)',
  () => ({
    executor: {
      name: 'sb_playwright',
      class: 'xlarge',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'Run stories tests',
          command: [
            'TEST_FILES=$(circleci tests glob "code/**/*.{stories}.{ts,tsx,js,jsx,cjs}" | sed "/e2e-sandbox\\//d" | sed "/e2e-internal\\//d" | sed "/node_modules\\//d")',
            'echo "$TEST_FILES" | circleci tests run --command="xargs pnpm test --reporter=junit --reporter=default --outputFile=./test-results/junit.xml"',
          ].join('\n'),
        },
      },
      testResults.persist(`test-results`),

      git.check(),
      ...workflow.cancelOnFailure(),
    ],
  }),
  [commonJobsNoOpJob]
);

// The Linux build's `dist`, with a Windows install that skips builds: the unit tests load no native
// addon.
const restoreWindowsForUnitTests = () => [
  git.checkout({ forceHttps: true }),
  node.installOnWindows(),
  pnpm.enable(),
  workspace.attach(WINDOWS_ROOT_DIR),
  {
    run: {
      name: 'Install dependencies',
      command: 'pnpm install --frozen-lockfile --ignore-scripts',
    },
  },
];

// ecosystem-qa also runs on Windows hosts. It is a pnpm project of its own, so the root install
// leaves its dependencies out.
const ecosystemQaSteps = () => [
  {
    run: {
      name: 'Install ecosystem-qa',
      working_directory: 'ecosystem-qa',
      command: 'pnpm install --frozen-lockfile --ignore-scripts',
    },
  },
  {
    run: {
      name: 'Run ecosystem-qa unit tests',
      working_directory: 'ecosystem-qa',
      command: `pnpm test ${UNIT_TEST_REPORTERS}`,
    },
  },
  testResults.persist(`ecosystem-qa/test-results`),
];

const WINDOWS_EXECUTOR = { name: 'win/default', size: 'large', shell: 'bash.exe' } as const;

export const testUnit_windows = defineJob(
  'Tests unit (windows)',
  () => ({
    executor: WINDOWS_EXECUTOR,
    steps: [
      ...restoreWindowsForUnitTests(),
      {
        run: {
          command: `pnpm test ${UNIT_TEST_REPORTERS}`,
          name: 'Run unit tests',
        },
      },
      testResults.persist(`test-results`),
      ...ecosystemQaSteps(),
    ],
  }),
  [commonJobsNoOpJob]
);

/** Run the unit tests whose imports reach `changedFiles` on Windows. */
export const defineAffectedUnitTests_windows = (changedFiles: readonly string[]) =>
  defineJob(
    'Tests (windows, affected)',
    () => ({
      executor: WINDOWS_EXECUTOR,
      steps: [
        ...restoreWindowsForUnitTests(),
        writeChangedFiles(changedFiles),
        {
          run: {
            name: 'Run affected tests',
            command: VITEST_RELATED,
          },
        },
        testResults.persist(`test-results`),
        ...(changedFiles.some((file) => file.startsWith('ecosystem-qa/'))
          ? ecosystemQaSteps()
          : []),
      ],
    }),
    [commonJobsNoOpJob]
  );

export const defineCircleciCompletion = (requires: JobOrNoOpJob[]) =>
  defineJob(
    'CircleCI completion',
    () => ({
      executor: {
        name: 'sb_barebones',
        class: 'small',
      },
      steps: [
        {
          run: {
            name: 'Workflow completed',
            command: 'echo "All required jobs completed successfully"',
          },
        },
      ],
    }),
    requires
  );

/** Report the failed jobs of a nightly `next` run to Slack, whatever state the workflow ends in. */
export const defineNightlyFailureReport = (completion: JobOrNoOpJob) =>
  defineJob(
    'Nightly failure report',
    () => ({
      executor: {
        name: 'sb_barebones',
        class: 'small',
      },
      steps: [
        git.checkout(),
        {
          run: {
            name: 'Report failed jobs to Slack',
            environment: {
              PIPELINE_NUMBER: '<< pipeline.number >>',
            },
            command: 'bash scripts/ci/report-nightly-failure.sh',
          },
        },
      ],
    }),
    [completion],
    { runsEvenIfRequirementsFail: true }
  );

const DOCGEN_HARNESS_DIR = 'code/lib/docgen-harness';
const DOCGEN_PERF_RESULTS_DIR = 'perf-results';

export const docgenMemoryGate = defineJob(
  'Docgen memory gate',
  () => ({
    executor: {
      name: 'sb_node_22_classic',
      class: 'medium+',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'Docgen-server re-extraction memory gate',
          working_directory: DOCGEN_HARNESS_DIR,
          command: 'pnpm bench:docgen-memory',
        },
      },
    ],
  }),
  [commonJobsNoOpJob]
);

export const docgenPerfGate = defineJob(
  'Docgen perf gate',
  () => ({
    executor: {
      name: 'sb_node_22_classic',
      class: 'medium+',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'Per-engine docgen perf budgets',
          working_directory: DOCGEN_HARNESS_DIR,
          command: `pnpm bench:docgen-perf-gate --out ./${DOCGEN_PERF_RESULTS_DIR}`,
          // A full run is ~5 minutes; the ceiling covers a hung compodoc child's ten-minute kill.
          no_output_timeout: '30m',
        },
      },
      artifact.persist(
        join(LINUX_ROOT_DIR, WORKING_DIR, DOCGEN_HARNESS_DIR, DOCGEN_PERF_RESULTS_DIR),
        'docgen-perf-results'
      ),
    ],
  }),
  [commonJobsNoOpJob]
);

export const docgenNativeTypeScriptFixtures = defineJob(
  'Docgen native TypeScript fixtures',
  () => ({
    executor: {
      name: 'sb_node_22_classic',
      class: 'medium+',
    },
    steps: [
      ...workflow.restoreLinux(),
      {
        run: {
          name: 'Harness fixtures on TypeScript 7.1',
          command: `pnpm exec vitest run --config ${DOCGEN_HARNESS_DIR}/vitest.config.native-typescript.ts ${UNIT_TEST_REPORTERS}`,
        },
      },
      testResults.persist(`test-results`),
    ],
  }),
  [commonJobsNoOpJob]
);

export const benchmarkPackages = defineJob(
  'Benchmark packages',
  () => ({
    executor: {
      name: 'sb_node_22_classic',
      class: 'medium+',
    },
    steps: [
      ...workflow.restoreLinux(),
      npm.installPinnedVersion(),
      verdaccio.start(),
      server.wait([...verdaccio.ports]),
      {
        run: {
          name: 'Benchmarking packages against base branch',
          command:
            'pnpm bench-packages --base-branch << pipeline.parameters.ghBaseBranch >> --pull-request << pipeline.parameters.ghPrNumber >> --upload',
          working_directory: 'scripts',
        },
      },
    ],
  }),
  [commonJobsNoOpJob]
);
