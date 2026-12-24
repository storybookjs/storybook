import codePackage from '../../code/package.json' with { type: 'json' };
import scriptsPackage from '../package.json' with { type: 'json' };

import { existsSync, readFileSync, readdirSync } from 'node:fs';

import { join } from 'pathe';
import { describe, expect, it } from 'vitest';

import {
  allTemplates,
  daily,
  docgenServerTemplates,
  normal,
  type TemplateKey,
} from '../../code/lib/cli-storybook/src/sandbox-templates.ts';
import { getCheckedWorkspaces } from '../tasks/check.ts';
import {
  FOCUS_TEMPLATES,
  PATH_TRIGGERED_JOBS,
  getFocusJobs,
  selectChromaticSiblings,
  selectDocgenBaselineSandboxes,
  selectFocusSandboxes,
  selectPathTriggeredJobs,
  templateDirs,
} from './focus.ts';
import { defineSandboxFlow } from './sandboxes.ts';
import { ensureRequiredJobs } from './utils/helpers.ts';
import { getJobs } from './workflow-jobs.ts';

const ROOT = join(import.meta.dirname, '../..');

describe('FOCUS_TEMPLATES', () => {
  it('holds every ci:daily template except the prerelease and internal ones', () => {
    const excluded = daily.filter((key) => !FOCUS_TEMPLATES.includes(key));

    expect(excluded).toEqual(
      daily.filter((key) => key.includes('prerelease') || allTemplates[key].isInternal)
    );
    expect(excluded.some((key) => key.startsWith('bench/'))).toBe(true);
    expect(excluded.some((key) => key.includes('prerelease'))).toBe(true);
  });

  it.each(FOCUS_TEMPLATES)(
    '%s loads packages from existing directories of this repository',
    (key) => {
      const dirs = Object.values(templateDirs(key)).flat();

      expect(dirs.length).toBeGreaterThan(0);
      expect(dirs.every((dir) => existsSync(join(ROOT, dir)))).toBe(true);
    }
  );
});

/** Every workspace package directory that some focus template loads, with a file inside it. */
const packageChanges = [
  ...new Set(FOCUS_TEMPLATES.flatMap((key) => Object.values(templateDirs(key)).flat())),
].map((dir) => ({ dir, file: `${dir}src/index.ts` }));
const loads = (key: string, dir: string) =>
  Object.values(templateDirs(key as (typeof FOCUS_TEMPLATES)[number])).some((dirs) =>
    dirs.includes(dir)
  );

describe('selectFocusSandboxes', () => {
  it.each(packageChanges)('runs a template that loads $dir', ({ dir, file }) => {
    expect(selectFocusSandboxes([file]).every((key) => loads(key, dir))).toBe(true);
  });

  const normalFocusTemplates = normal.filter((key) => FOCUS_TEMPLATES.includes(key));

  it.each(packageChanges.filter(({ dir }) => normalFocusTemplates.some((key) => loads(key, dir))))(
    'prefers a ci:normal template for $dir, which one loads',
    ({ file }) => {
      expect(selectFocusSandboxes([file]).every((key) => normal.includes(key))).toBe(true);
    }
  );

  it.each([
    'code/core/src/manager/App.tsx',
    'docs/get-started/introduction.mdx',
    'code/renderers/react/src/render.ts',
  ])('uses the React Vite sandbox for %s', (changedFile) => {
    expect(selectFocusSandboxes([changedFile])).toEqual(['react-vite/default-ts']);
  });

  it('prefers a framework match over a builder match', () => {
    expect(
      selectFocusSandboxes([
        'code/builders/builder-webpack5/src/index.ts',
        'code/frameworks/angular-vite/src/preset.ts',
      ])
    ).toEqual(['angular-vite/default-ts']);
  });

  it('runs one template in full for each changed package', () => {
    expect(
      selectFocusSandboxes([
        'code/renderers/react/src/render.ts',
        'code/renderers/vue3/src/render.ts',
      ])
    ).toEqual(['react-vite/default-ts', 'vue3-vite/default-ts']);
  });

  it('never picks a prerelease or internal template', () => {
    const selectable = daily.flatMap((key) =>
      Object.values(templateDirs(key)).flatMap((dirs) =>
        dirs.flatMap((dir) => selectFocusSandboxes([`${dir}src/index.ts`]))
      )
    );

    expect(selectable.some((key) => key.includes('prerelease'))).toBe(false);
    expect(selectable.some((key) => allTemplates[key].isInternal)).toBe(false);
  });
});

describe('selectChromaticSiblings', () => {
  it('selects nothing when no template package changed', () => {
    expect(
      selectChromaticSiblings(['react-vite/default-ts'], ['code/core/src/manager/App.tsx'])
    ).toEqual([]);
  });

  it.each([
    'code/core/template/stories/args.stories.ts',
    'code/core/template/__mocks__/lodash-es.js',
    'code/addons/docs/template/stories/docspage/basic.stories.ts',
  ])('covers every other template that runs Chromatic when %s changes', (file) => {
    expect(selectChromaticSiblings(['react-vite/default-ts'], [file]).toSorted()).toEqual(
      FOCUS_TEMPLATES.filter(
        (key) =>
          key !== 'react-vite/default-ts' && !allTemplates[key].skipTasks?.includes('chromatic')
      ).toSorted()
    );
  });

  it.each(packageChanges)(
    'covers every other template loading $dir that runs Chromatic',
    ({ dir, file }) => {
      const focused = selectFocusSandboxes([file]);
      const siblings = selectChromaticSiblings(focused, [file]);
      const expected = FOCUS_TEMPLATES.filter(
        (key) =>
          loads(key, dir) &&
          !focused.includes(key) &&
          !allTemplates[key].skipTasks?.includes('chromatic')
      );

      expect(siblings.toSorted()).toEqual(expected.toSorted());
    }
  );
});

describe('getFocusJobs', () => {
  const jobIds = (changedFiles: string[]) => getFocusJobs(changedFiles).map(({ id }) => id);

  it('runs the build, affected checks, and every React Vite sandbox job for a core change', () => {
    expect(jobIds(['code/core/src/core-server/build-dev.ts'])).toEqual([
      'build--linux',
      'typescript-validation--affected',
      'tests--linux--affected',
      'tests--windows--affected',
      'lint-and-format--affected',
      'local-storybook---chromatic',
      'sandboxes',
      'react-latest--vite---typescript---create',
      'react-latest--vite---typescript---dev',
      'react-latest--vite---typescript---chromatic',
      'react-latest--vite---typescript---vitest',
      'react-latest--vite---typescript---e2e',
    ]);
  });

  it.each(['pnpm-lock.yaml', 'code/addons/a11y/src/__snapshots__/a11yRunner.test.ts.snap'])(
    'runs the full unit suite instead of the affected tests when %s changed',
    (file) => {
      const ids = jobIds(['code/core/src/manager/App.tsx', file]);

      expect(ids).toContain('tests--linux');
      expect(ids).not.toContain('tests--linux--affected');
      expect(ids).toContain('tests-unit--windows');
      expect(ids).not.toContain('tests--windows--affected');
    }
  );

  it('runs the full Windows suite for a global input alone', () => {
    const ids = jobIds(['pnpm-lock.yaml']);

    expect(ids).toContain('tests-unit--windows');
    expect(ids).not.toContain('build--windows');
  });

  it('runs no Windows job for a diff without unit tests', () => {
    const ids = jobIds(['docs/index.mdx', '.github/workflows/stale.yml']);

    expect(ids.filter((id) => id.includes('windows'))).toEqual([]);
  });

  it('runs the ecosystem-qa tests on Windows only when ecosystem-qa changed', () => {
    const stepNames = (changedFiles: string[]) =>
      JSON.stringify(
        getFocusJobs(changedFiles)
          .find(({ id }) => id === 'tests--windows--affected')!
          .implementation('focus')
      );

    expect(stepNames(['ecosystem-qa/lib/evidence-file.ts'])).toContain(
      'Run ecosystem-qa unit tests'
    );
    expect(stepNames(['code/core/src/manager/App.tsx'])).not.toContain(
      'Run ecosystem-qa unit tests'
    );
  });

  it('adds only the create and Chromatic jobs of each sibling', () => {
    const ids = jobIds(['code/renderers/react/src/render.ts']);

    expect(ids.filter((id) => id.startsWith('tanstack-react-start-'))).toEqual([
      'tanstack-react-start-latest--vite---typescript---create',
      'tanstack-react-start-latest--vite---typescript---chromatic',
    ]);
  });

  it('runs one Svelte template in full and the others as Chromatic siblings', () => {
    const ids = jobIds(['code/renderers/svelte/src/render.ts']);

    expect(ids.filter((id) => id.startsWith('svelte-latest--vite---typescript---'))).toHaveLength(
      5
    );
    expect(ids.filter((id) => id.startsWith('sveltekit-'))).toEqual([
      'sveltekit-latest--vite---typescript---create',
      'sveltekit-latest--vite---typescript---chromatic',
    ]);
  });

  it('leaves out siblings that skip Chromatic', () => {
    const ids = jobIds(['code/renderers/react/src/render.ts']);

    expect(ids).toContain('next-js-latest--webpack---typescript---chromatic');
    expect(ids.some((id) => id.startsWith('bench--react-vite-default-ts--no-docs'))).toBe(false);
  });

  it('bakes the changed files into the affected typecheck and unit tests', () => {
    const changedFiles = ['code/core/src/manager/App.tsx', 'docs/index.mdx'];
    const affectedJobs = getFocusJobs(changedFiles).filter(({ id }) =>
      [
        'typescript-validation--affected',
        'tests--linux--affected',
        'tests--windows--affected',
      ].includes(id)
    );

    expect(affectedJobs).toHaveLength(3);
    for (const job of affectedJobs) {
      expect(job.implementation('focus')).toMatchObject({
        steps: expect.arrayContaining([
          {
            run: expect.objectContaining({
              environment: { CHANGED_FILES: changedFiles.join('\n') },
            }),
          },
        ]),
      });
    }
  });
});

describe('workspace manifest changes', () => {
  const jobIdsOf = (files: string[]) => getFocusJobs(files).map(({ id }) => id);
  const relatedFiles = (changedFiles: string[], id: string) => {
    const { steps } = getFocusJobs(changedFiles)
      .find((job) => job.id === id)!
      .implementation('focus') as {
      steps: { run?: { environment?: { CHANGED_FILES?: string } } }[];
    };
    return steps
      .find((step) => step.run?.environment?.CHANGED_FILES)!
      .run!.environment!.CHANGED_FILES!.split('\n');
  };
  const changedFiles = [
    'code/frameworks/angular-vite/package.json',
    'code/frameworks/angular-vite/src/preset.ts',
  ];

  it.each([
    ['tests--linux--affected', 'tests--linux'],
    ['tests--windows--affected', 'tests-unit--windows'],
  ])('runs %s with the tests of the package instead of %s', (affected, full) => {
    const files = relatedFiles(changedFiles, affected);

    expect(jobIdsOf(changedFiles)).not.toContain(full);
    expect(files).toContain('code/frameworks/angular-vite/src/preset.ts');
    expect(files).toContain('code/frameworks/angular-vite/src/preset.test.ts');
    expect(files).not.toContain('code/frameworks/angular-vite/package.json');
    expect(files.every((file) => file.startsWith('code/frameworks/angular-vite/'))).toBe(true);
  });

  it('relates the sources that other packages import, so their tests run too', () => {
    expect(relatedFiles(changedFiles, 'tests--linux--affected')).toContain(
      'code/frameworks/angular-vite/src/index.ts'
    );
  });

  it('relates the entry points of a package without tests', () => {
    expect(
      relatedFiles(['code/frameworks/html-vite/package.json'], 'tests--linux--affected')
    ).not.toEqual([]);
  });

  it('keeps every path-triggered job, as for any global input', () => {
    expect(selectPathTriggeredJobs(['code/addons/docs/package.json'])).toHaveLength(
      PATH_TRIGGERED_JOBS.length
    );
  });

  it('relates the tests of a deleted package without reading its manifest', () => {
    expect(() => getFocusJobs(['code/lib/deleted-package/package.json'])).not.toThrow();
  });

  it('still runs the full suite for the core manifest', () => {
    expect(jobIdsOf(['code/core/package.json'])).toContain('tests--linux');
  });

  it('runs the full suite when the related files would not fit on a Windows command line', () => {
    const manifests = ['addons', 'frameworks', 'lib', 'renderers'].flatMap((group) =>
      readdirSync(join(import.meta.dirname, '../../code', group))
        .map((dir) => `code/${group}/${dir}/package.json`)
        .filter((manifest) => existsSync(join(import.meta.dirname, '../..', manifest)))
    );
    const ids = jobIdsOf(manifests);

    expect(ids).toContain('tests--linux');
    expect(ids).toContain('tests-unit--windows');
  });
});

describe('docgen baseline coverage', () => {
  const ciDocgenTemplates = docgenServerTemplates().filter(
    (key) => daily.includes(key) && !key.includes('prerelease')
  );
  const createsSandbox = (changedFiles: string[], key: TemplateKey) =>
    getFocusJobs(changedFiles).some(({ id }) => id === defineSandboxFlow(key).createJob.id);

  it.each(
    ciDocgenTemplates.flatMap((key) =>
      [...new Set(Object.values(templateDirs(key)).flat())].map((dir) => ({
        key,
        dir,
      }))
    )
  )('creates the $key sandbox when $dir changes', ({ key, dir }) => {
    expect(createsSandbox([`${dir}src/index.ts`], key)).toBe(true);
  });

  it.each([
    'code/core/src/component-meta/ComponentMetaManager.ts',
    'code/core/src/csf-tools/jsdoc.ts',
    'code/core/src/docs-tools/argTypes/docgen/extractDocgenProps.ts',
    'code/core/src/common/utils/component-id.ts',
    'code/core/src/common/utils/component-path-from-story.ts',
    'code/core/src/common/utils/resolve-meta-component.ts',
    'code/core/src/common/utils/select-component-entry.ts',
    'code/core/src/common/utils/subcomponents.ts',
    'code/core/src/shared/open-service/services/docgen/server.ts',
    'code/core/src/shared/open-service/services/extraction-service.server.ts',
    'code/lib/docgen-harness/src/sandbox-baselines/run.ts',
  ])('creates every docgen sandbox when %s changes', (file) => {
    expect(existsSync(join(ROOT, file))).toBe(true);
    expect(ciDocgenTemplates.filter((key) => !createsSandbox([file], key))).toEqual([]);
  });

  it('does not add duplicate creates for shared changes or trigger on unrelated core changes', () => {
    const file = 'code/core/src/csf-tools/jsdoc.ts';
    const alreadyCreated = ciDocgenTemplates[0]!;

    expect(selectDocgenBaselineSandboxes([alreadyCreated], [file])).toEqual(
      ciDocgenTemplates.filter((key) => key !== alreadyCreated)
    );
    expect(selectDocgenBaselineSandboxes([], ['code/core/src/manager/App.tsx'])).toEqual([]);
    for (const key of ciDocgenTemplates) {
      expect(
        getFocusJobs([file]).filter(({ id }) => id === defineSandboxFlow(key).createJob.id)
      ).toHaveLength(1);
    }
  });
});

describe('selectPathTriggeredJobs', () => {
  const triggeredIds = (...changedFiles: string[]) =>
    selectPathTriggeredJobs(changedFiles).map(({ id }) => id);

  it.each(PATH_TRIGGERED_JOBS.flatMap(({ paths }) => paths))('%s exists', (path) => {
    expect(existsSync(join(ROOT, path))).toBe(true);
  });

  it('adds nothing for a change outside every trigger path', () => {
    expect(triggeredIds('code/core/src/core-server/build-dev.ts', 'docs/index.mdx')).toEqual([]);
  });

  it('adds every path-triggered job when a global input changed', () => {
    expect(triggeredIds('pnpm-lock.yaml')).toHaveLength(PATH_TRIGGERED_JOBS.length);
  });

  it('adds both init jobs for a CLI change and only init-features for a docs addon change', () => {
    expect(triggeredIds('code/lib/create-storybook/src/initiate.ts')).toEqual([
      'init-empty-react-vite-ts',
      'init-features',
    ]);
    expect(triggeredIds('code/addons/docs/src/preset.ts')).toEqual(['init-features']);
  });

  it("adds a renderer's portable stories job, and all of them for a preview-api or CSF change", () => {
    expect(triggeredIds('code/renderers/vue3/src/portable-stories.ts')).toEqual([
      'test-storybooks-portable-vue3',
    ]);
    for (const file of [
      'code/core/src/preview-api/modules/store/csf/portable-stories.ts',
      'code/core/src/csf/csf-utils.ts',
    ]) {
      expect(triggeredIds(file)).toEqual([
        'test-storybooks-portable-react',
        'test-storybooks-portable-vue3',
        'test-storybooks-portable-svelte',
        'test-storybooks-portable-nextjs',
      ]);
    }
  });

  it('adds the jobs that run the Vitest plugin and the test-run tool for a Vitest addon change', () => {
    expect(triggeredIds('code/addons/vitest/src/vitest-plugin/index.ts')).toEqual([
      'init-features',
      'test-storybooks-portable-react',
      'test-storybooks-mcp',
    ]);
  });

  it('adds the agent tooling job for a change to one of its projects or to what they use in scripts', () => {
    for (const file of [
      'agent-eval/lib/usage.ts',
      'ecosystem-qa/run.ts',
      'scripts/eval/eval.ts',
      'scripts/check/check-package.ts',
      'scripts/utils/gh.ts',
      'scripts/utils/esmain.ts',
      '.github/workflows/ecosystem-qa.yml',
      '.github/workflows/ecosystem-qa-pr.yml',
      '.github/workflows/ecosystem-qa-static.yml',
      '.github/workflows/ecosystem-qa-sweep.yml',
      '.github/workflows/ecosystem-qa-plan.yml',
      'code/core/src/core-server/utils/ghost-stories/get-candidates.ts',
      'code/core/src/shared/utils/ai-prompts.ts',
    ]) {
      expect(triggeredIds(file)).toEqual(['agent-tooling']);
    }
  });

  it('leaves the agent tooling job out for the rest of scripts', () => {
    for (const file of ['scripts/release/version.ts', 'scripts/tasks/compile.ts']) {
      expect(triggeredIds(file)).not.toContain('agent-tooling');
    }
  });

  it('adds the internal Storybook E2E and story tests for a manager change', () => {
    expect(triggeredIds('code/core/src/manager/App.tsx')).toEqual([
      'internal-storybook-e2e',
      'internal-storybook-build-e2e',
      'tests-stories--linux',
    ]);
  });
});

describe('defineAffectedLintAndFormat', () => {
  const runSteps = (...changedFiles: string[]) =>
    (
      getFocusJobs(changedFiles)
        .find(({ id }) => id === 'lint-and-format--affected')!
        .implementation('focus') as {
        steps: { run?: { name: string; command: string } }[];
      }
    ).steps.flatMap(({ run }) => (run && /Format|Lint|Docs/.test(run.name) ? [run] : []));

  it('checks only the changed files, linting each directory with paths relative to it', () => {
    expect(
      runSteps('code/core/src/manager/App.tsx', 'scripts/ci/focus.ts', 'docs/index.mdx')
    ).toEqual([
      expect.objectContaining({
        name: 'Format check changed files',
        environment: {
          FILES: 'code/core/src/manager/App.tsx\nscripts/ci/focus.ts\ndocs/index.mdx',
        },
      }),
      expect.objectContaining({
        name: 'Lint changed code files',
        working_directory: 'code',
        environment: { FILES: 'core/src/manager/App.tsx' },
      }),
      expect.objectContaining({
        name: 'Lint changed scripts files',
        working_directory: 'scripts',
        environment: { FILES: 'ci/focus.ts' },
      }),
      { name: 'Docs check', command: 'pnpm docs:check' },
    ]);
  });

  it('passes the unmatched-pattern flag once to each workspace linter', () => {
    const steps = runSteps('code/core/src/manager/App.tsx', 'scripts/ci/focus.ts');
    for (const [directory, manifest] of [
      ['code', codePackage],
      ['scripts', scriptsPackage],
    ] as const) {
      const step = steps.find((step) => step.name === `Lint changed ${directory} files`)!;
      const expanded = step.command.replace('pnpm lint:js:cmd', manifest.scripts['lint:js:cmd']);
      expect(expanded.match(/--no-error-on-unmatched-pattern/g)).toHaveLength(1);
    }
  });

  it('skips linting when no changed file is under code/ or scripts/', () => {
    expect(runSteps('docs/index.mdx').map(({ name }) => name)).toEqual([
      'Format check changed files',
      'Docs check',
    ]);
  });

  it('runs the docs check for a docs checker change but not for a code change', () => {
    expect(runSteps('scripts/docs/utils.ts')).toContainEqual({
      name: 'Docs check',
      command: 'pnpm docs:check',
    });
    expect(runSteps('code/core/src/manager/App.tsx').map(({ name }) => name)).not.toContain(
      'Docs check'
    );
  });

  it.each([
    ['.oxfmtrc.json', ['Format check', 'Lint changed code files']],
    ['code/.oxlintrc.json', ['Format check changed files', 'Lint code JS', 'Lint scripts']],
    ['pnpm-lock.yaml', ['Format check', 'Lint code JS', 'Lint scripts', 'Docs check']],
    [
      'code/addons/docs/package.json',
      ['Format check', 'Lint code JS', 'Lint scripts', 'Docs check'],
    ],
  ])('checks everything it covers when %s changed', (configFile, stepNames) => {
    expect(runSteps('code/core/src/manager/App.tsx', configFile).map(({ name }) => name)).toEqual(
      stepNames
    );
  });
});

/** `ci:normal` jobs that no focused run selects, and why. The nightly `ci:daily` run covers them. */
const NIGHTLY_ONLY_JOBS: Record<string, string> = {
  eslint: 'replaced by lint-and-format--affected',
  'format-check': 'replaced by lint-and-format--affected',
  'typescript-validation': 'replaced by typescript-validation--affected',
  'knip-validation': 'runs with --no-exit-code, so it cannot fail a run',
  'benchmark-packages': 'measures bundle sizes, not correctness',
  'tanstack-react-start-latest--vite---typescript---dev':
    'TanStack Router runs the tanstack-react framework in full; focus runs Start as a sibling',
  'tanstack-react-start-latest--vite---typescript---vitest':
    'TanStack Router runs the tanstack-react framework in full; focus runs Start as a sibling',
  'tanstack-react-start-latest--vite---typescript---e2e':
    'TanStack Router runs the tanstack-react framework in full; focus runs Start as a sibling',
};

describe('ci:normal coverage', () => {
  const ids = (jobs: Parameters<typeof ensureRequiredJobs>[0]) =>
    ensureRequiredJobs(jobs).map(({ id }) => id);

  const selectableByFocus = new Set(
    [
      ['pnpm-lock.yaml'],
      ...FOCUS_TEMPLATES.flatMap((key) =>
        Object.values(templateDirs(key)).flatMap((dirs) =>
          dirs.map((dir) => [`${dir}src/index.ts`])
        )
      ),
    ].flatMap((changedFiles) => ids(getFocusJobs(changedFiles)))
  );
  const normalJobs = ids(getJobs('normal', 'origin/next'));
  const internalTemplateJobs = new Set(
    normal
      .filter((key) => allTemplates[key].isInternal)
      .flatMap((key) => defineSandboxFlow(key).jobs.map(({ id }) => id))
  );

  it.each(normalJobs.filter((id) => !internalTemplateJobs.has(id)))(
    '%s runs in ci:focus or is listed as nightly-only',
    (id) => {
      expect(selectableByFocus.has(id) || id in NIGHTLY_ONLY_JOBS).toBe(true);
    }
  );

  it.each([...internalTemplateJobs])(
    '%s, of an internal template, never runs in ci:focus',
    (id) => {
      expect(normalJobs).toContain(id);
      expect(selectableByFocus.has(id)).toBe(false);
    }
  );

  it.each(Object.keys(NIGHTLY_ONLY_JOBS))(
    'nightly-only %s is a ci:normal job that ci:focus never selects',
    (id) => {
      expect(normalJobs).toContain(id);
      expect(selectableByFocus.has(id)).toBe(false);
    }
  );

  it('typescript-validation--affected can reach every workspace typescript-validation checks', async () => {
    const hasTsconfig = (dir: string) =>
      ['tsconfig.json', 'tsconfig.strict.json'].some((file) => existsSync(join(dir, file)));
    const hasNxCheckTarget = (dir: string) => {
      const project = join(dir, 'project.json');
      return (
        existsSync(project) && 'check' in (JSON.parse(readFileSync(project, 'utf8')).targets ?? {})
      );
    };

    const unreachable = (await getCheckedWorkspaces())
      .filter(({ location }) => {
        const dir = join(ROOT, 'code', location);
        return hasTsconfig(dir) && !hasNxCheckTarget(dir);
      })
      .map(({ name }) => name);

    expect(unreachable).toEqual([]);
  });
});
