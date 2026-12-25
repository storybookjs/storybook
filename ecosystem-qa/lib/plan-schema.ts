import { z } from 'zod';

import { SEMVER } from './cycle.ts';
import { issueLink, prCell } from './plan-cells.ts';
import { CatalogEntry, CheckId } from './schema.ts';
import { Tag } from './window.ts';

// GitHub renders a plan's text as Markdown, where a tag can fold every row after it into a closed
// block, and a character reference, a blank or filler character, or an empty tag shows a cell as
// empty. Where a code span or a link starts depends on GitHub's parser, so the rule holds for the
// whole text, inside code spans too.
const PlainText = z
  .string()
  .regex(/^\S(?:.*\S)?$/, 'expected one line of text')
  .regex(/^[ -~]*$/, 'expected printable ASCII only')
  .regex(/^[^<>]*$/, 'expected no "<" and no ">"')
  .regex(
    /^(?!.*&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);)/i,
    'expected no character reference such as "&nbsp;"'
  );
// A link or an image shows its text or nothing, while the agent reads its address too.
const NO_LINK = 'expected no Markdown link or image: write the address out';
const Text = PlainText.regex(/^(?!.*\]\()/, NO_LINK);
const Reason = Text.refine(
  (text) => (text.match(/[a-z]/gi)?.length ?? 0) >= 3,
  'expected at least three letters'
);
// A group source may link the issue or PR it comes from, in the form the plan links a PR.
const Source = PlainText.refine(
  (source) =>
    !source
      .replace(/!?\[#(\d+)\]\([^)]*\)/g, (link, number) =>
        [prCell, issueLink].some((cell) => cell(Number(number)) === link) ? '' : link
      )
      .includes(']('),
  NO_LINK
);
const RepoDir = Text.refine(
  (dir) => !dir.startsWith('/') && !dir.includes('\\') && !dir.split('/').includes('..'),
  'expected a relative path inside the repository'
);
const Slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'expected lower case letters, digits, and hyphens')
  .refine(
    (slug) => CheckId.safeParse(planCheckId(slug)).success,
    'expected a slug short enough for the check id plan.<slug>'
  );
const RepoId = CatalogEntry.shape.id;
const Sha = z.string().regex(/^[0-9a-f]{40}$/, 'expected a full commit SHA');
const PrNumber = z.int().positive();

// A decision cell of a group holds a manual check and its reason as `manual: <check> Why: <why>`,
// after the entries that test the group in part as `<entries>; manual for the rest: <check> Why: <why>`.
export const WHY = ' Why: ';
export const REST = '; manual for the rest: ';
const ManualCheck = Reason.refine((check) => !check.includes(WHY), `expected no "${WHY.trim()}"`);
const TestedBy = z.strictObject({ entries: z.array(Slug).min(1) });
const ByHand = z.strictObject({ manual: ManualCheck, why: Reason });
const NoQa = z.strictObject({ none: Reason });

// A PR outside a group that an entry tests in part needs no decision of both kinds: the entries
// list it, and its decision is the manual check of the rest.
const PrDecision = z.union([TestedBy, ByHand, NoQa]);
export const Decision = z.union([TestedBy, ByHand, TestedBy.extend(ByHand.shape), NoQa]).nullable();
export type Decision = z.infer<typeof Decision>;

const SKIP_IS_GONE =
  '"skip" is no decision: choose "manual" with the check a person does, or "none" with the reason no QA is needed';
const withoutSkip = <T extends z.ZodType>(schema: T) =>
  z
    .custom((value) => !(value && typeof value === 'object' && 'skip' in value), {
      error: SKIP_IS_GONE,
    })
    .pipe(schema);
const DraftDecision = withoutSkip(PrDecision);

const unique = (values: unknown[]) => new Set(values).size === values.length;
const PrList = z.array(PrNumber).refine(unique, 'a PR is listed twice');
const SomePrs = z.array(PrNumber).min(1).refine(unique, 'a PR is listed twice');

// The checklist and the issue print the line after the word "add".
export const Probe = Text.refine(
  (probe) => !/^adds?\s/i.test(probe),
  'expected the line to name what is added, because it reads after "add": drop the leading "add" or "adds"'
);

export const PlanEntry = z.strictObject({
  slug: Slug,
  title: Text,
  prs: SomePrs,
  batch: z.int().min(1),
  // What the run adds to the project after the upgrade, and where.
  probe: Probe.optional(),
  repos: z
    .array(z.strictObject({ id: RepoId, reason: Reason }))
    .min(1)
    .refine((repos) => unique(repos.map((repo) => repo.id)), 'a repo is listed twice'),
  steps: z.array(Text).min(1),
  expected: Text,
});
export type PlanEntry = z.infer<typeof PlanEntry>;

export const DiscoveredRepo = z.strictObject({
  id: RepoId,
  repo: CatalogEntry.shape.repo,
  commit: Sha,
  packageManager: CatalogEntry.shape.packageManager,
  storybookDir: RepoDir,
  major: z.int().positive(),
  stars: z.int().min(0),
  pushedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, 'expected a time like 2026-11-16T14:42:00Z'),
  reason: Reason,
});
export type DiscoveredRepo = z.infer<typeof DiscoveredRepo>;

// The row without a check holds the PRs that no entry tests and the draft has not decided yet.
export const ManualRow = z.union([
  z.strictObject({ check: ManualCheck, why: Reason, prs: SomePrs }),
  z.strictObject({ check: z.null(), why: z.null(), prs: SomePrs }),
]);
export type ManualRow = z.infer<typeof ManualRow>;
export const NoQaRow = z.strictObject({ reason: Reason, prs: SomePrs });
export type NoQaRow = z.infer<typeof NoQaRow>;

const GroupOfDraft = z.strictObject({ slug: Slug, source: Source, decision: Decision });
const GroupOfDraftInput = GroupOfDraft.extend({
  decision: withoutSkip(Decision.unwrap()).nullable(),
});
const Group = GroupOfDraft.extend({ prs: PrList });
// The PRs marked qa:skip that the draft has not put into a group yet share one row without a group.
export const GroupRow = z.union([Group, z.strictObject({ slug: z.null(), prs: SomePrs })]);
export type GroupRow = z.infer<typeof GroupRow>;

export const WindowBound = z.strictObject({ tag: Tag, sha: Sha });

export const Meta = z.strictObject({
  line: z.string().regex(/^\d+\.\d+$/, 'expected a line like 11.0'),
  version: z.string().regex(SEMVER, 'expected a version like 11.0.0-beta.3'),
  start: WindowBound,
  end: WindowBound,
  entriesPerRun: z.int().min(1),
});

export const Plan = Meta.extend({
  entries: z.array(PlanEntry),
  manual: z.array(ManualRow),
  none: z.array(NoQaRow),
  groups: z.array(GroupRow),
  discovered: z.array(DiscoveredRepo),
});
export type Plan = z.infer<typeof Plan>;

export const planCheckId = (slug: string): string => `plan.${slug}`;

const PrKey = z.string().regex(/^[1-9]\d*$/, 'expected a PR number');

export const PlanDraft = z.strictObject({
  entries: z.array(PlanEntry).default([]),
  discovered: z.array(DiscoveredRepo).default([]),
  decisions: z.record(PrKey, DraftDecision).default({}),
  groups: z.array(GroupOfDraftInput).default([]),
  groupOf: z.record(PrKey, Slug).default({}),
});
export type PlanDraft = z.infer<typeof PlanDraft>;
