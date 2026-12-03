import type { z } from 'zod';

import {
  code,
  fail,
  numberOrText,
  orNull,
  prsCell,
  repoCell,
  uncode,
  unPrs,
  unRepoCell,
} from './plan-cells.ts';
import {
  type Decision,
  DiscoveredRepo,
  GroupRow,
  ManualRow,
  type Meta,
  NoQaRow,
  type Plan,
  type PlanEntry,
  REST,
  WHY,
  type WindowBound,
} from './plan-schema.ts';

type TableKey = Exclude<keyof Plan, keyof z.infer<typeof Meta> | 'entries'>;

export const decisionCell = (decision: Decision): string => {
  if (decision === null) {
    return '';
  }
  if ('none' in decision) {
    return `none: ${decision.none}`;
  }
  const manual = 'manual' in decision ? `${decision.manual}${WHY}${decision.why}` : '';
  if (!('entries' in decision)) {
    return `manual: ${manual}`;
  }
  const entries = decision.entries.map(code).join(', ');
  return manual ? `${entries}${REST}${manual}` : entries;
};
const MANUAL_CELL = `"manual: <check>${WHY}<why the sweep cannot test it>"`;
const PART_CELL = `"<entries>${REST}<check>${WHY}<why the sweep cannot test it>"`;
const unManual = (text: string, form: string) => {
  const at = text.indexOf(WHY);
  return at > 0 && text.length > at + WHY.length
    ? { manual: text.slice(0, at), why: text.slice(at + WHY.length) }
    : fail(`expected a check and its reason, as ${form}`);
};
const unDecision = (cell: string): unknown => {
  if (cell === '') {
    return null;
  }
  const [, kind, rest = ''] = /^(skip|manual|none):\s*(.*)$/.exec(cell) ?? [];
  if (kind === 'skip') {
    throw new Error(
      `"skip:" is no decision: choose ${MANUAL_CELL} for a check a person does, or "none: <reason>" for a change that needs no QA`
    );
  }
  for (const separator of [WHY, REST]) {
    if (cell.split(separator).length > 2) {
      fail(`expected "${separator.trim()}" once in the decision, found it twice`);
    }
  }
  if (kind === 'none') {
    return rest ? { none: rest } : fail('expected the reason why no QA is needed after "none:"');
  }
  if (kind === 'manual') {
    return unManual(rest, MANUAL_CELL);
  }
  const at = cell.indexOf(REST);
  const slugs = at === -1 ? cell : cell.slice(0, at);
  let entries: string[];
  try {
    entries = slugs.split(/,\s*/).map(uncode);
  } catch {
    throw new Error(
      `expected entry slugs in backticks, ${PART_CELL}, ${MANUAL_CELL}, "none: <reason>", or an empty cell, found "${cell}"`
    );
  }
  return at === -1
    ? { entries }
    : { entries, ...unManual(cell.slice(at + REST.length), PART_CELL) };
};

export type Table<Row> = {
  heading: string;
  columns: readonly string[];
  schema: z.ZodType<Row>;
  encode: (row: Row) => string[];
  decode: (cells: string[]) => unknown;
};

export const TABLES: { [K in TableKey]: Table<Plan[K][number]> } = {
  manual: {
    heading: 'PRs that need manual QA',
    columns: ['Check', 'Why the sweep cannot test it', 'PRs'],
    schema: ManualRow,
    encode: (row) => [row.check ?? '', row.why ?? '', prsCell(row.prs)],
    decode: ([check, why, prs]) => {
      if (!check !== !why) {
        fail(
          check
            ? 'expected why the sweep cannot test it next to the check'
            : 'expected the check a person does next to why the sweep cannot test it'
        );
      }
      return { check: orNull(check!), why: orNull(why!), prs: unPrs(prs!) };
    },
  },
  none: {
    heading: 'PRs that need no QA',
    columns: ['Reason', 'PRs'],
    schema: NoQaRow,
    encode: (row) => [row.reason, prsCell(row.prs)],
    decode: ([reason, prs]) => ({
      reason: reason || fail('expected the reason why these PRs need no QA'),
      prs: unPrs(prs!),
    }),
  },
  groups: {
    heading: 'Groups of PRs marked qa:skip',
    columns: ['Group', 'Source', 'Decision', 'PRs'],
    schema: GroupRow,
    encode: (row) =>
      row.slug === null
        ? ['', '', '', prsCell(row.prs)]
        : [code(row.slug), row.source, decisionCell(row.decision), prsCell(row.prs)],
    decode: ([slug, source, decision, prs]) =>
      slug === ''
        ? { slug: null, prs: unPrs(prs!) }
        : { slug: uncode(slug!), source, decision: unDecision(decision!), prs: unPrs(prs!) },
  },
  discovered: {
    heading: 'Discovered repos',
    columns: [
      'Id',
      'Repo at its commit',
      'Package manager',
      'Storybook directory',
      'Storybook major',
      'Stars',
      'Pushed at',
      'Reason',
    ],
    schema: DiscoveredRepo,
    encode: (row) => [
      code(row.id),
      repoCell(row.repo, row.commit),
      row.packageManager,
      row.storybookDir,
      String(row.major),
      String(row.stars),
      row.pushedAt,
      row.reason,
    ],
    decode: ([id, repo, packageManager, storybookDir, major, stars, pushedAt, reason]) => ({
      id: uncode(id!),
      ...unRepoCell(repo!),
      packageManager,
      storybookDir,
      major: numberOrText(major!),
      stars: numberOrText(stars!),
      pushedAt,
      reason,
    }),
  },
};
export const TABLE_KEYS = Object.keys(TABLES) as TableKey[];

export const OVERVIEW_COLUMNS = ['Entry', 'Batch', 'Repos', 'PRs'] as const;
const overviewCells = (entry: PlanEntry) => [
  `${entry.probe === undefined ? '' : 'Probe: '}${code(entry.slug)} ${entry.title}`,
  String(entry.batch),
  entry.repos.map((repo) => code(repo.id)).join(', '),
  String(entry.prs.length),
];

export const META_FIELDS = {
  line: 'Line',
  version: 'Version',
  start: 'Window start',
  end: 'Window end',
  entriesPerRun: 'Entries per run',
} as const;
export type MetaKey = keyof typeof META_FIELDS;

export const boundCell = (bound: z.infer<typeof WindowBound>) => `${code(bound.tag)} ${bound.sha}`;

export const tableRow = (cells: string[]) =>
  `| ${cells.map((cell) => cell.replaceAll('|', '\\|')).join(' | ')} |`;
export const tableHead = (columns: readonly string[]) => [
  tableRow([...columns]),
  tableRow(columns.map(() => '---')),
];

const titleLine = (line: string) => `# QA plan for Storybook ${line}`;
export const OVERVIEW_HEADING = '## Changes to test';
export const STEPS_HEADING = '## Steps';

export type PlanLayout = {
  meta: Record<MetaKey, number>;
  overview: number[];
  entries: {
    heading: number;
    prs: number;
    batch: number;
    probe?: number;
    repos: number[];
    steps: number[];
    expected: number;
  }[];
  tables: Record<TableKey, { heading: number; rows: number[] }>;
};

export const layoutPlan = (plan: Plan): { lines: string[]; at: PlanLayout } => {
  const lines: string[] = [];
  const add = (text: string) => lines.push(text);

  add(titleLine(plan.line));
  add('');
  tableHead(['Field', 'Value']).forEach(add);
  const metaCells: Record<MetaKey, string> = {
    line: plan.line,
    version: plan.version,
    start: boundCell(plan.start),
    end: boundCell(plan.end),
    entriesPerRun: String(plan.entriesPerRun),
  };
  const meta = Object.fromEntries(
    (Object.keys(META_FIELDS) as MetaKey[]).map((key) => [
      key,
      add(tableRow([META_FIELDS[key], metaCells[key]])),
    ])
  ) as Record<MetaKey, number>;
  add('');

  add(OVERVIEW_HEADING);
  add('');
  tableHead(OVERVIEW_COLUMNS).forEach(add);
  const overview = plan.entries.map((entry) => add(tableRow(overviewCells(entry))));

  const tables = Object.fromEntries(
    TABLE_KEYS.map((key) => {
      const table = TABLES[key] as Table<unknown>;
      add('');
      const heading = add(`## ${table.heading}`);
      add('');
      tableHead(table.columns).forEach(add);
      const rows = plan[key].map((row) => add(tableRow(table.encode(row))));
      return [key, { heading, rows }];
    })
  ) as PlanLayout['tables'];

  add('');
  add(STEPS_HEADING);
  const entries = plan.entries.map((entry) => {
    add('');
    const heading = add(`### ${code(entry.slug)} ${entry.title}`);
    add('');
    return {
      heading,
      prs: add(`- PRs: ${prsCell(entry.prs)}`),
      batch: add(`- Batch: ${entry.batch}`),
      ...(entry.probe === undefined ? {} : { probe: add(`- Probe: ${entry.probe}`) }),
      repos: entry.repos.map((repo) => add(`- Repo ${code(repo.id)}: ${repo.reason}`)),
      steps: entry.steps.map((step) => add(`- Step: ${step}`)),
      expected: add(`- Expected: ${entry.expected}`),
    };
  });

  return { lines, at: { meta, overview, entries, tables } };
};

export const renderPlan = (plan: Plan): string => `${layoutPlan(plan).lines.join('\n')}\n`;
