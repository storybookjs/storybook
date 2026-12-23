import { z } from 'zod';

import { CHECK_IDS, TIERS } from '../checks.ts';
import { cycleRepo, SEMVER } from './cycle.ts';
import { canPushTo } from './push-targets.ts';
import { BUILD_COMMIT } from './target.ts';

export const RepoClass = z.enum(['owned', 'tier1', 'tier2']);
export type RepoClass = z.infer<typeof RepoClass>;
export const Engine = z.enum(['claude', 'codex']);
export type Engine = z.infer<typeof Engine>;
export const SandboxKind = z.enum(['docker', 'bwrap', 'seatbelt', 'none']);
export const Os = z.enum(['linux', 'windows', 'macos']);
export type Os = z.infer<typeof Os>;
export const Effort = z.enum(['low', 'medium', 'high']);

export const FRAMEWORKS = [
  '@storybook/angular',
  '@storybook/angular-vite',
  '@storybook/ember',
  '@storybook/html-vite',
  '@storybook/nextjs',
  '@storybook/nextjs-vite',
  '@storybook/preact-vite',
  '@storybook/react-native',
  '@storybook/react-native-web-vite',
  '@storybook/react-vite',
  '@storybook/react-webpack5',
  '@storybook/server-webpack5',
  '@storybook/svelte-vite',
  '@storybook/sveltekit',
  '@storybook/tanstack-react',
  '@storybook/vue3-vite',
  '@storybook/web-components-vite',
  'storybook-react-rsbuild',
  'storybook-vue3-rsbuild',
  'storybook-web-components-rsbuild',
] as const;
const Framework = z.enum(FRAMEWORKS);
type Framework = z.infer<typeof Framework>;
const Builder = z.enum(['vite', 'webpack5', 'rsbuild', 'metro']);
type Builder = z.infer<typeof Builder>;
export const Feature = z.enum(['vitest', 'docs', 'a11y', 'test-runner', 'msw']);
export type Feature = z.infer<typeof Feature>;

const VITE_WITHOUT_SUFFIX = new Set<Framework>([
  '@storybook/sveltekit',
  '@storybook/tanstack-react',
]);

export const builderOf = (framework: Framework): Builder => {
  if (framework.endsWith('-rsbuild')) {
    return 'rsbuild';
  }
  if (framework === '@storybook/react-native') {
    return 'metro';
  }
  return framework.endsWith('-vite') || VITE_WITHOUT_SUFFIX.has(framework) ? 'vite' : 'webpack5';
};

const Tags = z
  .strictObject({
    framework: Framework,
    builder: Builder,
    major: z.int().positive(),
    features: z.array(Feature),
  })
  .refine((tags) => tags.builder === builderOf(tags.framework), {
    message: 'the builder is not the one the framework package uses',
    path: ['builder'],
  });

const FULL_SHA = /^[0-9a-f]{40}$/;

export const pushesCycle = (entry: { class: RepoClass; pushTo?: string }): boolean =>
  entry.class === 'owned' || entry.pushTo !== undefined;

export const CatalogEntry = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/),
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
    pushTo: z
      .string()
      .regex(/^[\w.-]+\/[\w.-]+$/)
      .optional(),
    ref: z.string().min(1),
    class: RepoClass,
    packageManager: z.enum(['npm', 'pnpm', 'yarn', 'bun']),
    storybookDir: z.string().min(1),
    // Set only where the project's version files disagree with what it needs.
    node: z
      .string()
      .regex(/^\d+(?:\.\d+){0,2}$/)
      .optional(),
    windows: z.boolean(),
    tags: Tags.optional(),
  })
  .refine((entry) => entry.class !== 'tier1' || entry.pushTo !== undefined, {
    message: 'a tier 1 entry needs pushTo, the fork that holds its baseline',
    path: ['pushTo'],
  })
  .refine((entry) => !pushesCycle(entry) || canPushTo(cycleRepo(entry)), {
    message: 'no push token is configured for the owner of the repository that receives the cycle',
    path: ['pushTo'],
  })
  .refine((entry) => pushesCycle(entry) || FULL_SHA.test(entry.ref), {
    message: 'an entry without a push target needs a full commit SHA as its ref',
    path: ['ref'],
  })
  .refine((entry) => pushesCycle(entry) || !entry.windows, {
    message:
      'an entry without a push target runs on Linux only, because Windows runs the agent without a sandbox',
    path: ['windows'],
  });
export type CatalogEntry = z.infer<typeof CatalogEntry>;

export const Catalog = z
  .array(CatalogEntry)
  .refine((entries) => new Set(entries.map((entry) => entry.id)).size === entries.length, {
    message: 'catalog ids must be unique',
  });

// A static id of checks.ts or the id of a plan entry; `agentOutput` narrows it to the ids of one run.
export const CheckId = z
  .string()
  .max(80)
  .regex(/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/);

const Version = z.string().regex(SEMVER);

// A model id is letters, digits, dots, colons and hyphens. The value reaches the issue body
// from result.json, which the Windows cell writes on a host the agent shares, so nothing that
// could close the metadata fence may pass.
const ModelId = z.string().regex(/^[A-Za-z0-9][\w.:-]{0,99}$/);

// Evidence is named relative to the evidence directory, at most one directory deep, and no segment
// may start with a dot, so a name can never climb out of that directory.
const EvidenceName = z.string().regex(/^[\w-][\w.-]*(?:\/[\w-][\w.-]*)?$/);
const Sha = z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/);

export const CheckResult = z.strictObject({
  id: CheckId,
  label: z.string(),
  state: z.enum(['pass', 'fail', 'n/a', 'blocked', 'skip']),
  note: z.string().optional(),
});

export const Finding = z.strictObject({
  checkId: CheckId,
  title: z.string().min(1),
  baseline: z.enum(['pass', 'fail', 'not-captured', 'not-applicable']),
  expected: z.string().min(1),
  actual: z.string().min(1),
  errorText: z.string().optional(),
  reproSteps: z.array(z.string().min(1)).min(1),
  evidence: z.strictObject({
    png: EvidenceName.optional(),
    gif: EvidenceName.optional(),
    logs: z.array(EvidenceName),
  }),
  windowsOnly: z.boolean(),
  // The script that shows this finding again on any version, and the variables its upgrade needs.
  replay: z
    .strictObject({
      script: EvidenceName,
      env: z
        .array(
          z
            .string()
            .max(500)
            .regex(/^[A-Za-z_]\w*=.*$/)
        )
        .max(20),
    })
    .optional(),
  severityHint: z.enum(['S0', 'S1', 'S2', 'S3', 'S4']).optional(),
});
export type Finding = z.infer<typeof Finding>;

export const Tier = z.enum(TIERS);
export type Tier = z.infer<typeof Tier>;

// The agent reads the schema next to the checklist, so the schema names the ids of the run only,
// in the order given: one list of ids in one order.
//
// A plan check is read by the person who triages the plan, so each one carries a note, and a
// `fail` carries a finding even when the agent doubts the plan's expectation.
export const agentOutput = (
  ids: readonly [string, ...string[]],
  planIds: readonly string[] = []
) => {
  const id = z.enum(z.tuple([CheckId], CheckId).parse(ids));
  return z
    .strictObject({
      storybookVersionBefore: Version.nullable(),
      storybookVersionInstalled: z.string().nullable(),
      checks: z.array(CheckResult.extend({ id })),
      findings: z.array(Finding.extend({ checkId: id })),
    })
    .superRefine((output, ctx) => {
      const reported = output.checks.map((check) => check.id);
      for (const id of ids) {
        const count = reported.filter((reportedId) => reportedId === id).length;
        if (count !== 1) {
          ctx.addIssue({
            code: 'custom',
            path: ['checks'],
            message: `check "${id}" must be reported exactly once, found ${count}`,
          });
        }
      }
      for (const [index, check] of output.checks.entries()) {
        if (!planIds.includes(check.id)) {
          continue;
        }
        if (!check.note?.trim()) {
          ctx.addIssue({
            code: 'custom',
            path: ['checks', index, 'note'],
            message: `plan check "${check.id}" needs a note with what you saw`,
          });
        }
        if (
          check.state === 'fail' &&
          !output.findings.some((finding) => finding.checkId === check.id)
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['findings'],
            message: `plan check "${check.id}" is "fail" and needs a finding`,
          });
        }
      }
      for (const [index, finding] of output.findings.entries()) {
        const check = output.checks.find((candidate) => candidate.id === finding.checkId);
        if (check?.state !== 'fail') {
          ctx.addIssue({
            code: 'custom',
            path: ['findings', index, 'checkId'],
            message: `finding for "${finding.checkId}" needs that check to be "fail"`,
          });
        }
      }
    });
};

export const AgentOutput = agentOutput(CHECK_IDS);

export const PlanRecord = z.strictObject({
  file: z.string().regex(/^[\w.-]+\.md$/),
  hash: z.string().regex(/^[0-9a-f]{12}$/),
  batch: z.int().min(1),
  part: z.int().min(1),
  entries: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        prs: z.array(z.int().positive()).min(1),
      })
    )
    .min(1),
});
export type PlanRecord = z.infer<typeof PlanRecord>;

export const RunRequestRecord = z.strictObject({
  entry: CatalogEntry,
  plan: PlanRecord.optional(),
  version: z.string(),
  // The commit whose pkg.pr.new build the run upgraded to, in place of the release `version`.
  build: z.string().regex(BUILD_COMMIT).optional(),
  engine: Engine,
  model: ModelId,
  effort: Effort,
  tier: Tier,
  sandbox: SandboxKind,
  os: Os,
  fake: z.boolean(),
});

export const RunResultFile = z.strictObject({
  request: RunRequestRecord,
  // Optional because records written before this field existed must still load.
  storybookVersionBefore: Version.nullable().optional(),
  storybookVersionInstalled: z.string().nullable(),
  startSha: Sha,
  headSha: Sha.nullable(),
  checks: z.array(CheckResult),
  findings: z.array(Finding),
  usage: z.strictObject({
    inputTokens: z.number(),
    outputTokens: z.number(),
    cacheReadTokens: z.number().optional(),
    cacheWriteTokens: z.number().optional(),
    usd: z.number().nonnegative().nullable(),
    model: ModelId,
    priceSource: z.enum(['agent', 'table']),
  }),
  timing: z.strictObject({
    startedAt: z.string(),
    finishedAt: z.string(),
    wallSeconds: z.number(),
    installSeconds: z.number().optional(),
  }),
  machine: z.strictObject({
    node: z.string(),
    freeDiskMbAtEnd: z.number().optional(),
  }),
  // Relative to the directory of result.json, so a downloaded artifact still resolves.
  paths: z.strictObject({
    runLog: z.string(),
    session: z.string().optional(),
    evidenceDir: z.string(),
    bundle: z.string().optional(),
  }),
  status: z.enum(['ok', 'agent-failed', 'output-invalid', 'timeout']),
  error: z.string().optional(),
  // The error the sandbox raised after the agent had finished, when the answer came from the run log.
  recoveredFrom: z.string().optional(),
  cutShort: z.string().optional(),
  // The tag or build commit whose MIGRATION.md the agent read, or `checkout` for a tested version
  // without a tag.
  migrationGuide: z.string().optional(),
});
export type RunResultFile = z.infer<typeof RunResultFile>;

const Source = z.strictObject({
  resultPath: z.string(),
  repo: z.string(),
  os: Os,
  engine: Engine,
  model: ModelId,
  sandbox: SandboxKind,
  version: z.string(),
  versionBefore: Version.optional(),
  fake: z.boolean(),
});
export type Source = z.infer<typeof Source>;

// The filer pushes with a write token to the repository, branch and head named here, so they come
// from the catalog, the run request and the bundle header, never from what result.json says.
export const Cycle = z.strictObject({
  repo: CatalogEntry.shape.repo,
  branch: z.string(),
  startSha: Sha,
  headSha: Sha.nullable(),
  bundle: z.string().nullable(),
});
export type Cycle = z.infer<typeof Cycle>;

export const EvidenceFile = z.strictObject({
  localPath: z.string(),
  name: EvidenceName,
  bytes: z.number().int().nonnegative(),
});
export type EvidenceFile = z.infer<typeof EvidenceFile>;

// What one run of a replay script says about the finding.
export const Replay = z.discriminatedUnion('result', [
  z.strictObject({ result: z.literal('good') }),
  z.strictObject({ result: z.literal('bad'), symptom: z.string().min(1) }),
  z.strictObject({ result: z.literal('untestable'), reason: z.string().min(1) }),
]);
export type Replay = z.infer<typeof Replay>;

export const Verdict = z.enum(['regression', 'pre-existing', 'unconfirmed', 'undecided']);
export type Verdict = z.infer<typeof Verdict>;

const Numbered = z.strictObject({ number: z.int().positive(), title: z.string() });

export const Investigation = z.strictObject({
  mergedPrs: z.int().nonnegative(),
  // `matches` are the words of the finding that the PR's title or files hold, the heaviest first.
  suspects: z.array(Numbered.extend({ matches: z.array(z.string()) })),
  buildPrs: z.array(Numbered),
  issues: z.array(Numbered.extend({ state: z.string() })),
  problems: z.array(z.string()),
});
export type Investigation = z.infer<typeof Investigation>;

const ReplayTarget = z.strictObject({
  version: Version,
  build: z.string().regex(BUILD_COMMIT).optional(),
});

export const Confirmation = z.strictObject({
  verdict: Verdict,
  reason: z.string(),
  candidate: ReplayTarget,
  control: ReplayTarget,
  replays: z.strictObject({ candidate: z.array(Replay), control: z.array(Replay) }),
  investigation: Investigation.optional(),
});
export type Confirmation = z.infer<typeof Confirmation>;

const Fingerprint = z.string().regex(/^[0-9a-f]{16}$/);

// The confirmation of each issue proposal that was replayed, by its fingerprint.
export const Confirmations = z.record(Fingerprint, Confirmation);
export type Confirmations = z.infer<typeof Confirmations>;

// The root-cause grouping a model or a person writes for one collect, as `groups.json`.
export const Grouping = z.strictObject({
  groups: z.array(
    z.strictObject({
      // The first member states the cause; the proposal takes its finding, title and evidence.
      members: z.array(Fingerprint).min(1),
      // An issue that matches by similarity rather than by fingerprint.
      existingIssue: z.number().int().optional(),
      // A person's verdict that the group is not a bug to file, with the reason. Only a person
      // writes it: the model's answer has no such field.
      skip: z.string().min(1).optional(),
    })
  ),
});
export type Grouping = z.infer<typeof Grouping>;

const Related = z.strictObject({
  fingerprint: Fingerprint,
  checkId: CheckId,
  // Already safe to print inline: the agent's title, sanitized when the proposal was built.
  title: z.string().min(1),
  sources: z.array(Source).min(1),
});

const ProposalBase = {
  fingerprint: Fingerprint,
  title: z.string().min(1),
  sources: z.array(Source).min(1),
  // The other members of the group, which share the fate of the lead: filed with it or silenced with it.
  related: z.array(Related),
};

const ReportBase = {
  ...ProposalBase,
  // One key for each finding of the group in each run that saw it. The filer adds no comment whose
  // keys the issue already has.
  sightings: z.array(z.string().regex(/^[0-9a-f]{12}$/)).min(1),
  labels: z.array(z.string()),
  milestone: z.string(),
  finding: Finding,
  cycle: Cycle,
  runUrl: z.string(),
  planEntries: z
    .array(
      z.strictObject({
        slug: PlanRecord.shape.entries.element.shape.id,
        // Already safe to print inline: the plan's title, sanitized when the proposal was built.
        title: z.string().min(1),
        prs: PlanRecord.shape.entries.element.shape.prs,
        // A code span of the plan's probe line, safe to print inline like the title.
        probe: z.string().min(1).optional(),
        // The plan's steps and expected outcome, each a code span safe to print inline, a step
        // after the links of the PRs it names.
        steps: z.array(z.string().min(1)).min(1),
        expected: z.string().min(1),
      })
    )
    .min(1)
    .optional(),
};

export const Proposal = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('issue'),
    ...ReportBase,
    system: z.string(),
    assetDir: z.string(),
    evidence: z.array(EvidenceFile),
    // Absent when the agent wrote no script or did not run on Linux, where the replays run.
    replay: z
      .strictObject({
        entry: CatalogEntry.shape.id,
        script: z.string(),
        env: z.array(z.string()),
      })
      .optional(),
    confirmation: Confirmation.optional(),
    // A closed issue this cluster matched: the bug came back, so it is filed anew and linked.
    previousIssue: z.number().int().optional(),
  }),
  z.strictObject({
    kind: z.literal('comment'),
    ...ReportBase,
    existingIssue: z.number().int(),
    // Set when the issue is closed and its fix landed after the tested version was published.
    reason: z.literal('fixed-later').optional(),
  }),
  z.strictObject({
    kind: z.literal('suppressed'),
    ...ProposalBase,
    existingIssue: z.number().int(),
    // `known` is an exact fingerprint in the issue body; `like-known` is a link of the grouping file
    // to an issue closed as not planned with qa:known.
    reason: z.enum(['known', 'fixed-later', 'like-known']),
  }),
  z.strictObject({ kind: z.literal('skipped'), ...ProposalBase, reason: z.string().min(1) }),
]);
export type Proposal = z.infer<typeof Proposal>;
export type IssueProposal = Extract<Proposal, { kind: 'issue' }>;
export type CommentProposal = Extract<Proposal, { kind: 'comment' }>;

// What file.ts hands to the comment of the batch: the fingerprint of each issue proposal it filed,
// to the issue that holds its finding.
export const FiledIssues = z.record(z.string(), z.number().int().positive());
export type FiledIssues = z.infer<typeof FiledIssues>;
