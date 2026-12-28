import type { z } from 'zod';

import { fail, numberOrText, unPrs } from './plan-cells.ts';
import {
  META_FIELDS,
  type MetaKey,
  OVERVIEW_COLUMNS,
  OVERVIEW_HEADING,
  STEPS_HEADING,
  type Table,
  TABLE_KEYS,
  TABLES,
} from './plan-layout.ts';
import { Meta, Plan, PlanEntry, Probe } from './plan-schema.ts';

const unBound = (cell: string): unknown => {
  const match = /^`([^`]+)` (\S+)$/.exec(cell);
  return match ? { tag: match[1], sha: match[2] } : cell;
};

export class PlanSyntaxError extends Error {
  readonly line: number;

  constructor(line: number, message: string) {
    super(message);
    this.line = line;
  }
}

const firstIssue = (error: z.ZodError) => {
  const issue = error.issues[0]!;
  return issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message;
};

const ENTRY_FIELDS: [RegExp, (raw: RawEntry, value: string, key?: string) => void][] = [
  [
    /^- PRs: (.*)$/,
    (raw, value) => {
      raw.prs = unPrs(value);
    },
  ],
  [
    /^- Batch: (.*)$/,
    (raw, value) => {
      raw.batch = numberOrText(value);
    },
  ],
  [
    /^- Probe: (.*)$/,
    (raw, value) => {
      const probe = Probe.safeParse(value);
      raw.probe = probe.success ? probe.data : fail(`probe: ${firstIssue(probe.error)}`);
    },
  ],
  [
    /^- Repo `([^`]+)`: (.*)$/,
    (raw, id, reason) => {
      raw.repos.push({ id, reason });
    },
  ],
  [
    /^- Step: (.*)$/,
    (raw, value) => {
      raw.steps.push(value);
    },
  ],
  [
    /^- Expected: (.*)$/,
    (raw, value) => {
      raw.expected = value;
    },
  ],
];
type RawEntry = {
  slug: string;
  title: string;
  prs?: unknown;
  batch?: unknown;
  probe?: string;
  repos: { id: string; reason?: string }[];
  steps: string[];
  expected?: string;
};

// The overview table is derived from the entries, so the parser skips its rows, and checkPlanText
// refuses a file in which they differ from what render writes for the entries.
export const parsePlan = (text: string): Plan => {
  const lines = text.replace(/\n$/, '').split('\n');
  let i = 0;
  const fail = (message: string, line = i + 1): never => {
    throw new PlanSyntaxError(line, message);
  };
  const attempt = <T>(read: () => T, line: number): T => {
    try {
      return read();
    } catch (error) {
      if (error instanceof PlanSyntaxError) {
        throw error;
      }
      return fail(error instanceof Error ? error.message : String(error), line);
    }
  };
  const valid = <T>(schema: z.ZodType<T>, value: unknown, line: number): T => {
    const result = schema.safeParse(value);
    return result.success ? result.data : fail(firstIssue(result.error), line);
  };
  const skipBlank = () => {
    while (i < lines.length && lines[i]!.trim() === '') {
      i++;
    }
  };
  const expectLine = (want: string) => {
    skipBlank();
    if (lines[i]?.trim() !== want) {
      fail(`expected "${want}"`);
    }
    i++;
  };
  const cellsOf = (expected: number): string[] => {
    const line = lines[i]!.trim();
    if (!line.startsWith('|') || !line.endsWith('|') || line.endsWith('\\|')) {
      fail('expected a table row that starts and ends with "|"');
    }
    const cells = line
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map((cell) => cell.trim().replaceAll('\\|', '|'));
    if (cells.length !== expected) {
      fail(`expected ${expected} cells, found ${cells.length}`);
    }
    return cells;
  };
  const readTable = (columns: readonly string[]): { cells: string[]; line: number }[] => {
    skipBlank();
    if (!lines[i]?.startsWith('|') || cellsOf(columns.length).join('|') !== columns.join('|')) {
      fail(`expected the columns ${columns.join(', ')}`);
    }
    i++;
    if (!lines[i]?.startsWith('|') || !cellsOf(columns.length).every((c) => /^:?-+:?$/.test(c))) {
      fail('expected the separator row of the table');
    }
    i++;
    const rows = [];
    while (i < lines.length && lines[i]!.startsWith('|')) {
      rows.push({ cells: cellsOf(columns.length), line: i + 1 });
      i++;
    }
    return rows;
  };

  if (!/^# QA plan for Storybook \S+$/.test(lines[0] ?? '')) {
    fail('expected "# QA plan for Storybook <line>"');
  }
  i++;

  const metaLines: Partial<Record<MetaKey, number>> = {};
  const metaValues: Record<string, unknown> = {};
  const fieldKeys = new Map(
    (Object.entries(META_FIELDS) as [MetaKey, string][]).map(([key, name]) => [name, key])
  );
  for (const { cells, line } of readTable(['Field', 'Value'])) {
    const key = fieldKeys.get(cells[0]!) ?? fail(`unknown field "${cells[0]}"`, line);
    metaLines[key] = line;
    metaValues[key] =
      key === 'start' || key === 'end'
        ? unBound(cells[1]!)
        : key === 'entriesPerRun'
          ? numberOrText(cells[1]!)
          : cells[1];
  }
  const metaResult = Meta.safeParse(metaValues);
  if (!metaResult.success) {
    const issue = metaResult.error.issues[0]!;
    fail(firstIssue(metaResult.error), metaLines[issue.path[0] as MetaKey] ?? i);
  }

  expectLine(OVERVIEW_HEADING);
  readTable(OVERVIEW_COLUMNS);

  const tables = Object.fromEntries(
    TABLE_KEYS.map((key) => {
      const table = TABLES[key] as Table<unknown>;
      expectLine(`## ${table.heading}`);
      const rows = readTable(table.columns).map(({ cells, line }) =>
        valid(
          table.schema,
          attempt(() => table.decode(cells), line),
          line
        )
      );
      return [key, rows];
    })
  );

  expectLine(STEPS_HEADING);
  const entries: PlanEntry[] = [];
  for (skipBlank(); lines[i]?.startsWith('### '); skipBlank()) {
    const headingLine = i + 1;
    const heading =
      /^### `([^`]*)` (.*)$/.exec(lines[i]!) ?? fail('expected "### `<slug>` <title>"');
    const raw: RawEntry = { slug: heading[1]!, title: heading[2]!, repos: [], steps: [] };
    i++;
    skipBlank();
    while (i < lines.length && lines[i]!.startsWith('- ')) {
      const line = lines[i]!;
      const field = ENTRY_FIELDS.find(([pattern]) => pattern.test(line));
      if (!field) {
        fail(
          'expected one of "- PRs:", "- Batch:", "- Probe:", "- Repo `<id>`:", "- Step:", "- Expected:"'
        );
      }
      const [pattern, apply] = field!;
      const [, value, extra] = pattern.exec(line)!;
      attempt(() => apply(raw, value!, extra), i + 1);
      i++;
    }
    entries.push(valid(PlanEntry, raw, headingLine));
  }

  if (i < lines.length) {
    fail('unexpected line after the last entry');
  }
  return Plan.parse({ ...metaResult.data, entries, ...tables });
};
