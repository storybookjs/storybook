import { SEMVER, versionLine } from './cycle.ts';
import {
  boundCell,
  layoutPlan,
  OVERVIEW_HEADING,
  type PlanLayout,
  renderPlan,
  TABLES,
} from './plan-layout.ts';
import { parsePlan, PlanSyntaxError } from './plan-parse.ts';
import { headerOfName } from './plan-request.ts';
import { readStep } from './plan-runs.ts';
import type { Decision, GroupRow, ManualRow, NoQaRow, Plan, PlanEntry } from './plan-schema.ts';
import type { CatalogEntry } from './schema.ts';
import type { QaStatus, Window, WindowPr } from './window.ts';

type Problem = { line: number; message: string };

// `file` is the name of the plan file, which the line and the version of its header have to match.
export type CheckContext = {
  catalog: CatalogEntry[];
  window?: Window;
  // The name of the plan file. Without it, the rule that the name agrees with the header is off.
  file?: string;
};

type RuleInput = CheckContext & { plan: Plan; at: PlanLayout; lines: string[] };
type Rule = (input: RuleInput) => Problem[];

// Every place of a PR in the plan: the entries that test it, and its one row in a table.
export type Place = { line: number } & (
  | { kind: 'entry'; slug: string }
  | { kind: 'manual'; row: ManualRow }
  | { kind: 'none'; row: NoQaRow }
  | { kind: 'group'; group: GroupRow }
);

export const placesOf = (plan: Plan, at: PlanLayout): Map<number, Place[]> => {
  const places = new Map<number, Place[]>();
  const put = (pr: number, place: Place) => places.set(pr, [...(places.get(pr) ?? []), place]);
  plan.entries.forEach((entry, index) =>
    entry.prs.forEach((pr) =>
      put(pr, { kind: 'entry', slug: entry.slug, line: at.entries[index]!.prs })
    )
  );
  plan.manual.forEach((row, index) =>
    row.prs.forEach((pr) => put(pr, { kind: 'manual', row, line: at.tables.manual.rows[index]! }))
  );
  plan.none.forEach((row, index) =>
    row.prs.forEach((pr) => put(pr, { kind: 'none', row, line: at.tables.none.rows[index]! }))
  );
  plan.groups.forEach((group, index) =>
    group.prs.forEach((pr) =>
      put(pr, { kind: 'group', group, line: at.tables.groups.rows[index]! })
    )
  );
  return places;
};

const prList = (prs: number[]) => prs.map((pr) => `#${pr}`).join(', ');
const names = (decision: Decision, slug: string) =>
  !!decision && 'entries' in decision && decision.entries.includes(slug);

const unknownSlugs = (decision: Decision, slugs: Set<string>): string[] =>
  decision && 'entries' in decision ? decision.entries.filter((slug) => !slugs.has(slug)) : [];

const duplicates = <Key>(keys: Key[], lines: number[], message: (key: Key) => string): Problem[] =>
  keys.flatMap((key, index) =>
    keys.indexOf(key) < index ? [{ line: lines[index]!, message: message(key) }] : []
  );

const namesAreUnique: Rule = ({ plan, at }) => [
  ...duplicates(
    plan.entries.map((entry) => entry.slug),
    at.entries.map((entry) => entry.heading),
    (slug) => `the slug \`${slug}\` is used twice`
  ),
  ...duplicates(
    plan.groups.map((group) => group.slug),
    at.tables.groups.rows,
    (slug) =>
      slug === null ? 'a second row of PRs without a group' : `the group \`${slug}\` is used twice`
  ),
  ...duplicates(
    plan.discovered.map((repo) => repo.id),
    at.tables.discovered.rows,
    (id) => `the id \`${id}\` is used twice`
  ),
  ...duplicates(
    plan.manual.map((row) => row.check),
    at.tables.manual.rows,
    (check) =>
      check === null
        ? 'a second row of PRs without a decision'
        : `the check "${check}" has a row already`
  ),
  ...duplicates(
    plan.none.map((row) => row.reason),
    at.tables.none.rows,
    (reason) => `the reason "${reason}" has a row already`
  ),
];

// A PR has at most one row. An entry that tests a PR leaves it no row of no QA, but a row of manual
// QA for the part that no entry tests, and a PR marked qa:skip keeps its row in a group, whose decision
// then names every entry that lists the PR.
const prsHaveOnePlace: Rule = ({ plan, at }) =>
  [...placesOf(plan, at)].flatMap(([pr, places]) => {
    const rows = places.filter((place) => place.kind !== 'entry');
    const [row] = rows;
    return [
      ...rows.slice(1).map((place) => ({
        line: place.line,
        message: `#${pr} has a row already, at line ${row!.line}`,
      })),
      ...places.flatMap((place) => {
        if (place.kind !== 'entry' || !row || (row.kind === 'manual' && row.row.check !== null)) {
          return [];
        }
        if (row.kind !== 'group') {
          return [
            {
              line: row.line,
              message: `#${pr} is tested by \`${place.slug}\`, so it has no row in "${TABLES[row.kind].heading}"`,
            },
          ];
        }
        return row.group.slug === null || names(row.group.decision, place.slug)
          ? []
          : [
              {
                line: place.line,
                message: `#${pr} is listed here, but its group \`${row.group.slug}\` does not name \`${place.slug}\``,
              },
            ];
      }),
    ];
  });

const versionIsOnLine: Rule = ({ plan, at }) => {
  const [, major, minor] = SEMVER.exec(plan.version)!;
  return `${major}.${minor}` === plan.line
    ? []
    : [{ line: at.meta.version, message: `version ${plan.version} is not on line ${plan.line}` }];
};

const nameMatchesHeader: Rule = ({ plan, at, file }) => {
  const named = file === undefined ? undefined : headerOfName(file);
  if (!named) {
    return [];
  }
  return [
    ...(named.line === plan.line
      ? []
      : [
          {
            line: at.meta.line,
            message: `the name ${file} is of the line ${named.line}, not of the line ${plan.line} of the plan`,
          },
        ]),
    ...(named.version === undefined || named.version === plan.version
      ? []
      : [
          {
            line: at.meta.version,
            message: `the name ${file} is of the version ${named.version}, not of the version ${plan.version} of the plan`,
          },
        ]),
  ];
};

const entryRepos = ({ plan, at }: RuleInput) =>
  plan.entries.flatMap((entry, index) =>
    entry.repos.map(({ id }, repo) => ({ id, line: at.entries[index]!.repos[repo]! }))
  );

const reposAreKnown: Rule = (input) => {
  const { plan, at, catalog } = input;
  const cataloged = new Set(catalog.map((entry) => entry.id));
  const discovered = new Set(plan.discovered.map((repo) => repo.id));
  return [
    ...plan.discovered.flatMap((repo, index) =>
      cataloged.has(repo.id)
        ? [
            {
              line: at.tables.discovered.rows[index]!,
              message: `\`${repo.id}\` is a catalog id, so it cannot be a discovered repo too`,
            },
          ]
        : []
    ),
    ...entryRepos(input)
      .filter(({ id }) => !cataloged.has(id) && !discovered.has(id))
      .map(({ id, line }) => ({
        line,
        message: `\`${id}\` is no catalog id and no id of "${TABLES.discovered.heading}"`,
      })),
  ];
};

const discoveredReposAreListed: Rule = (input) => {
  const listed = new Set(entryRepos(input).map(({ id }) => id));
  return input.plan.discovered.flatMap((repo, index) =>
    listed.has(repo.id)
      ? []
      : [
          {
            line: input.at.tables.discovered.rows[index]!,
            message: `\`${repo.id}\` is a discovered repo that no entry lists: list it in the repos of an entry, or remove its row`,
          },
        ]
  );
};

const reposAreCurrent: Rule = (input) => {
  const { plan, catalog } = input;
  const oldest = Number(plan.line.split('.')[0]) - 1;
  const majors = new Map<string, number | undefined>([
    ...catalog.map((entry) => [entry.id, entry.tags?.major] as const),
    ...plan.discovered.map((repo) => [repo.id, repo.major] as const),
  ]);
  return entryRepos(input).flatMap(({ id, line }) => {
    const major = majors.get(id);
    return major !== undefined && major < oldest
      ? [
          {
            line,
            message: `\`${id}\` is on Storybook ${major}, more than one major behind ${plan.line}`,
          },
        ]
      : [];
  });
};

const rowsAreDecided: Rule = ({ plan, at }) =>
  plan.manual.flatMap(({ check, prs }, index) =>
    check === null
      ? [
          {
            line: at.tables.manual.rows[index]!,
            message: `${prList(prs)} ${prs.length === 1 ? 'has' : 'have'} no decision`,
          },
        ]
      : []
  );

const batchesHaveNoGap: Rule = ({ plan, at }) => {
  const batches = [...new Set(plan.entries.map((entry) => entry.batch))].sort((a, b) => a - b);
  const gap = batches.findIndex((batch, index) => batch !== index + 1);
  if (gap === -1) {
    return [];
  }
  const missing = gap + 1;
  const index = plan.entries.findIndex((entry) => entry.batch > missing);
  return [{ line: at.entries[index]!.batch, message: `batch ${missing} has no entry` }];
};

// A run that tests the project itself never holds the files of a probe.
const probesHaveOwnBatches: Rule = ({ plan, at }) =>
  plan.entries.flatMap((entry, index) => {
    const first = plan.entries.find((other) => other.batch === entry.batch)!;
    const isProbe = (it: PlanEntry) => it.probe !== undefined;
    if (isProbe(first) === isProbe(entry)) {
      return [];
    }
    const [probe, other] = isProbe(entry) ? [entry, first] : [first, entry];
    return [
      {
        line: at.entries[index]!.batch,
        message: `batch ${entry.batch} holds the probe \`${probe.slug}\` and the entry \`${other.slug}\`, which is no probe: a batch holds probes only or no probe`,
      },
    ];
  });

// The run and a reader take a text that says "Probe:" for the mark of a probe, so the token stands
// only in the "- Probe:" line of one. An overview row repeats its entry's title, which is checked
// at the entry's heading.
// GitHub shows `Probe\:` as `Probe:`.
const PROBE_TOKEN = /probe\s*\\?:/i;
const probeTokenMarksProbesOnly: Rule = ({ lines, at }) => {
  const exempt = new Set([...at.overview, ...at.entries.flatMap(({ probe }) => probe ?? [])]);
  return lines.flatMap((text, index) => {
    const line = index + 1;
    const token = exempt.has(line) ? undefined : PROBE_TOKEN.exec(text)?.[0];
    return token === undefined
      ? []
      : [
          {
            line,
            message: `holds "${token}", which marks a probe and stands only in the "- Probe:" line of one: reword the text`,
          },
        ];
  });
};

const stepsNameEntryPrs: Rule = ({ plan, at }) =>
  plan.entries.flatMap((entry, index) => {
    const steps = entry.steps.map((step) => readStep(step).prs);
    const named = steps.some((prs) => prs.length > 0);
    return steps.flatMap((prs, step) => {
      const line = at.entries[index]!.steps[step]!;
      if (named && prs.length === 0) {
        return [
          {
            line,
            message: `another step of \`${entry.slug}\` names its PRs, so this one does too: start it with the PRs whose change it tests, as "#${entry.prs[0]}: "`,
          },
        ];
      }
      return prs
        .filter((pr) => !entry.prs.includes(pr))
        .map((pr) => ({
          line,
          message: `the step names #${pr}, which is no PR of \`${entry.slug}\``,
        }));
    });
  });

const groupsAreDecided: Rule = ({ plan, at }) => {
  const slugs = new Set(plan.entries.map((entry) => entry.slug));
  return plan.groups.flatMap((group, index) => {
    const line = at.tables.groups.rows[index]!;
    if (group.slug === null) {
      return [
        {
          line,
          message: `${prList(group.prs)} ${group.prs.length === 1 ? 'is' : 'are'} in no group`,
        },
      ];
    }
    return group.decision === null
      ? [{ line, message: `the group \`${group.slug}\` has no decision` }]
      : unknownSlugs(group.decision, slugs).map((slug) => ({
          line,
          message: `the group \`${group.slug}\` names \`${slug}\`, which is no entry of this plan`,
        }));
  });
};

const PRIVATE_LINK = /\b(?:linear\.app|notion\.(?:so|site|com)|(?:[\w-]+\.)*slack\.com)\b/i;

const noPrivateLinks: Rule = ({ lines }) =>
  lines.flatMap((text, index) =>
    PRIVATE_LINK.test(text)
      ? [{ line: index + 1, message: 'links to Linear, Notion, or Slack, which the plan must not' }]
      : []
  );

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

// A scheme starts at the first letter of every run of letters, so `see:http://x`, `1.http://x`, and
// `-xhttp://x` each hold a URL. Punctuation at the end belongs to the sentence around the URL.
const URL_AT = /(?<![a-z])(?=([a-z][a-z\d+.-]*:[^ ]*))/gi;
const TRAILING_PUNCTUATION = /[.,;:!?'"`)\]}>]+$/;

// The URL parser reads a backslash as a slash and curl reads it as a character, so
// `http://localhost\@example.com` is localhost to one and example.com to the other.
const readingsOf = (url: string) => [url, url.replaceAll('\\', '%5C')].map((it) => URL.parse(it));

const offLocalhost = (text: string): string[] =>
  [...text.matchAll(URL_AT)].flatMap(([, candidate]) => {
    const url = candidate!.replace(TRAILING_PUNCTUATION, '');
    if (!url.includes(':')) {
      return [];
    }
    const readings = readingsOf(url);
    const host = readings.map((reading) => reading?.hostname).find((it) => it && !LOOPBACK.has(it));
    if (host) {
      return [`${url} has the host ${host}, not localhost`];
    }
    return readings.includes(null) ? [`${url} is a URL that the URL parser cannot read`] : [];
  });

const textsOf = (decision: Decision): string[] => {
  if (decision === null) {
    return [];
  }
  if ('none' in decision) {
    return [decision.none];
  }
  return 'manual' in decision ? [decision.manual, decision.why] : [];
};

const decisionTexts = ({ plan, at }: RuleInput) => [
  ...plan.manual.flatMap((row, index) =>
    [row.check ?? '', row.why ?? ''].map((text) => ({ text, line: at.tables.manual.rows[index]! }))
  ),
  ...plan.none.map((row, index) => ({ text: row.reason, line: at.tables.none.rows[index]! })),
  ...plan.groups.flatMap((group, index) =>
    group.slug === null
      ? []
      : textsOf(group.decision).map((text) => ({ text, line: at.tables.groups.rows[index]! }))
  ),
];

type TextField = 'title' | 'probe' | 'reason' | 'step' | 'expected' | 'decision';

interface PlanText {
  field: TextField;
  text: string;
  line: number;
  /** For a step, the steps of its entry that come after it. */
  laterSteps: string[];
}

const planText = (field: TextField, text: string, line: number, laterSteps: string[] = []) => ({
  field,
  text,
  line,
  laterSteps,
});

const planTexts = (input: RuleInput): PlanText[] => [
  ...input.plan.entries.flatMap((entry, index) => {
    const layout = input.at.entries[index]!;
    return [
      planText('title', entry.title, layout.heading),
      ...(entry.probe === undefined ? [] : [planText('probe', entry.probe, layout.probe!)]),
      ...entry.repos.map((repo, n) => planText('reason', repo.reason, layout.repos[n]!)),
      ...entry.steps.map((text, step) =>
        planText('step', text, layout.steps[step]!, entry.steps.slice(step + 1))
      ),
      planText('expected', entry.expected, layout.expected),
    ];
  }),
  ...decisionTexts(input).map(({ text, line }) => planText('decision', text, line)),
];

const textStaysOnLocalhost: Rule = (input) =>
  planTexts(input).flatMap(({ text, line }) =>
    offLocalhost(text).map((message) => ({ line, message }))
  );

// The upgrade commit of the run reads `qa: upgrade storybook to <version>`.
const VERSION_MENTION =
  /(?<![\w-])((?:@storybook\/[\w.-]+@|(?:create-)?storybook@)[\^~]?|upgrade storybook to )(\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)/gi;
const UPGRADE = /(?<![\w-])storybook(?:@\S+)?\s+upgrade\b|\bupgrade storybook to\b/i;

const isStartOfUpgrade = (prefix: string, rest: string) =>
  (prefix.toLowerCase().startsWith('create-storybook@') || /^\s+init\b/.test(rest)) &&
  UPGRADE.test(rest);

// A version of another line, such as the 10.x a project starts from, is a choice of the step, and so
// is the version a project is made with before the same step or a later step of its entry upgrades it.
const versionsAreThePlans: Rule = (input) => {
  const { version, line: planLine } = input.plan;
  return planTexts(input).flatMap(({ text, line, laterSteps }) =>
    [...text.matchAll(VERSION_MENTION)]
      .filter(
        ({ 0: mention, 1: prefix, 2: named, index }) =>
          versionLine(named!) === planLine &&
          named !== version &&
          !isStartOfUpgrade(prefix!, [text.slice(index + mention.length), ...laterSteps].join('\n'))
      )
      .map(({ 0: mention, 1: prefix, 2: named }) => ({
        line,
        message: `\`${mention}\` names ${named}, but the plan tests ${version}: write \`${prefix}${version}\``,
      }))
  );
};

// A path such as `/index.json`, `/run/42`, `/users/42`, or `/home` is also how a step names a route of
// an app, so only a path under a folder that a scratch or machine file lands in counts as one of the
// filesystem: `/tmp` and `/var` in any case, the other folders as the system writes them, `/private`
// only with the folder of macOS below it, and `/home` only with a user and a file below it.
const SYSTEM_PATH =
  /(?<![\w.:/~$-])(?:~(?=\/)|\$\{?(?:HOME|TMPDIR)\}?|\/(?:[Tt][Mm][Pp]|[Vv][Aa][Rr]|private\/(?:tmp|var|etc)|Users|Volumes|root|etc|usr|dev|proc|sys)(?![\w.-])|\/home(?=(?:\/[^\s/`'"),;]+){2}))(?:\/[^\s`'"),;]*)?/g;
const URL_WITH_AUTHORITY = /(?<![a-z])[a-z][a-z\d+.-]*:\/\/\S*/gi;
const NO_CONTENT = new Set(['/dev/null', '/dev/stdout', '/dev/stderr']);

const withoutWebUrls = (text: string) =>
  text.replace(URL_WITH_AUTHORITY, (url) =>
    url.toLowerCase().startsWith('file://') ? ` ${url.slice('file://'.length)}` : ' '
  );

const outsidePaths = (text: string): string[] =>
  [...withoutWebUrls(text).matchAll(SYSTEM_PATH)]
    .map(([path]) => path.replace(TRAILING_PUNCTUATION, ''))
    .filter((path) => !NO_CONTENT.has(path));

// A run reads and writes only in the project and the evidence directory, and the plans name the
// evidence directory in words, so an absolute path never lies in it.
const RUN_FIELDS = new Set<TextField>(['probe', 'step', 'expected']);

const stepsStayInProject: Rule = (input) =>
  planTexts(input)
    .filter(({ field }) => RUN_FIELDS.has(field))
    .flatMap(({ text, line }) =>
      outsidePaths(text).map((path) => ({
        line,
        message: `\`${path}\` is an absolute path outside the project and the evidence directory: check cannot tell a read from a write, so it refuses the path whatever the step does with it; write a path relative to the project, or a file name in the evidence directory`,
      }))
    );

type ManualCheckRow = { manual: string; why: string; line: number; prs: number[] };

export const manualChecksOf = (plan: Plan, at: PlanLayout): ManualCheckRow[] => [
  ...plan.manual.flatMap((row, index) =>
    row.check === null
      ? []
      : [{ manual: row.check, why: row.why, prs: row.prs, line: at.tables.manual.rows[index]! }]
  ),
  ...plan.groups.flatMap((group, index) =>
    group.slug !== null && group.decision && 'manual' in group.decision
      ? [
          {
            manual: group.decision.manual,
            why: group.decision.why,
            prs: group.prs,
            line: at.tables.groups.rows[index]!,
          },
        ]
      : []
  ),
];

// The manual checks go into an issue, where a mention notifies a person and a reference posts on a
// PR, and a check that points to a PR cannot be followed without that PR open. Whether GitHub
// links a form depends on its parser, so none of them may stand anywhere, in a code span either. An
// `@` after a letter or a digit cannot follow markup, so it starts no mention.
const REFERENCE = /(?<![a-z\d])@|#\d|GH-\d|(?:pull|issues)\/\d/i;

const manualChecksStayInert: Rule = ({ plan, at }) =>
  manualChecksOf(plan, at).flatMap(({ manual, why, line }) =>
    [manual, why].some((text) => REFERENCE.test(text))
      ? [
          {
            line,
            message:
              'a manual check names no person, PR, or issue, in a code span either: write out what to do, and name a package in words, such as "the Storybook React package"',
          },
        ]
      : []
  );

export const VERIFIED = 'verified by hand';
export const needsDecision = (status: QaStatus) => status === 'needed' || status === 'undeclared';
export const needsGroup = (pr: WindowPr) => pr.status === 'skip';

// Each needed or undeclared PR of the window is tested or has a row of manual QA or of no QA, each
// PR marked qa:skip has a row in a group, and no other PR has a place.
const matchesWindow: Rule = ({ plan, at, window }) => {
  if (!window) {
    return [];
  }
  const bounds = (
    [
      ['start', { tag: window.from, sha: window.fromSha }],
      ['end', { tag: window.to, sha: window.toSha }],
    ] as const
  ).flatMap(([key, bound]) =>
    plan[key].tag === bound.tag && plan[key].sha === bound.sha
      ? []
      : [{ line: at.meta[key], message: `the window has ${boundCell(bound)}` }]
  );

  const places = placesOf(plan, at);
  const ofWindow = new Map(window.prs.map((pr) => [pr.number, pr]));
  const groupsHeading = TABLES.groups.heading;
  const prs = window.prs.flatMap((pr): Problem[] => {
    const own = places.get(pr.number) ?? [];
    const rows = own.filter((place) => place.kind !== 'entry');
    if (needsGroup(pr)) {
      return rows.length === 0
        ? [
            {
              line: at.tables.groups.heading,
              message: `#${pr.number} of the window is in no row of "${groupsHeading}"`,
            },
          ]
        : rows.flatMap((place) =>
            place.kind === 'group'
              ? []
              : [
                  {
                    line: place.line,
                    message: `#${pr.number} is marked qa:skip, so it belongs in a group`,
                  },
                ]
          );
    }
    if (!needsDecision(pr.status)) {
      return own.map((place) => ({
        line: place.line,
        message: `#${pr.number} is ${VERIFIED} in the window, so the plan does not decide it`,
      }));
    }
    if (own.length === 0) {
      return [
        {
          line: at.tables.manual.heading,
          message: `#${pr.number} of the window is in no entry and no row of "${TABLES.manual.heading}" or "${TABLES.none.heading}"`,
        },
      ];
    }
    return rows.flatMap((place) =>
      place.kind === 'group'
        ? [
            {
              line: place.line,
              message: `#${pr.number} is not marked qa:skip, so it belongs in no group`,
            },
          ]
        : []
    );
  });
  const strangers = [...places]
    .filter(([pr]) => !ofWindow.has(pr))
    .flatMap(([pr, own]) =>
      own.map((place) => ({ line: place.line, message: `#${pr} is not in the window` }))
    );
  return [...bounds, ...prs, ...strangers];
};

const RULES: Rule[] = [
  namesAreUnique,
  prsHaveOnePlace,
  versionIsOnLine,
  nameMatchesHeader,
  versionsAreThePlans,
  reposAreKnown,
  discoveredReposAreListed,
  reposAreCurrent,
  rowsAreDecided,
  batchesHaveNoGap,
  probesHaveOwnBatches,
  probeTokenMarksProbesOnly,
  stepsNameEntryPrs,
  groupsAreDecided,
  noPrivateLinks,
  textStaysOnLocalhost,
  stepsStayInProject,
  manualChecksStayInert,
  matchesWindow,
];

const checkPlan = (plan: Plan, context: CheckContext): Problem[] => {
  const { lines, at } = layoutPlan(plan);
  return RULES.flatMap((rule) => rule({ ...context, plan, at, lines })).sort(
    (a, b) => a.line - b.line
  );
};

// The spacing in and around table cells, the dashes of a separator row, and spaces at the ends of a
// line are what format repairs, so two lines that differ only there are the same line.
const formOf = (line: string) => {
  const text = line.trim();
  if (!text.startsWith('|')) {
    return text;
  }
  const cells = text
    .slice(1, -1)
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
  return cells.every((cell) => /^:?-+:?$/.test(cell)) ? '|---|' : `| ${cells.join(' | ')} |`;
};

// Lines count per heading, so that of two equal lines in one entry the one that goes is named,
// and not an equal line of another entry.
const linesUnderHeadings = (text: string) => {
  let heading = '';
  return text.split('\n').flatMap((line, index) => {
    const form = formOf(line);
    heading = form.startsWith('#') ? form : heading;
    return form === '' ? [] : [{ heading, key: `${heading}\n${form}`, line: index + 1 }];
  });
};

const LINE_LOST =
  'format would drop or change this line: a field written twice keeps only its last value, so remove the one you do not mean';
const OVERVIEW_LOST =
  'format writes the overview from the entries under "## Steps", and this row disagrees with its entry or has none: when the entry is what you changed, delete this row and run format again; when this row is what you changed, change or add the entry instead';

const droppedLines = (text: string, formatted: string): Problem[] => {
  const left = new Map<string, number>();
  for (const { key } of linesUnderHeadings(formatted)) {
    left.set(key, (left.get(key) ?? 0) + 1);
  }
  return linesUnderHeadings(text).flatMap(({ heading, key, line }) => {
    const count = left.get(key) ?? 0;
    left.set(key, count - 1);
    return count > 0
      ? []
      : [{ line, message: heading === OVERVIEW_HEADING ? OVERVIEW_LOST : LINE_LOST }];
  });
};

export const formatPlanText = (text: string): { text: string } | { problems: Problem[] } => {
  let formatted: string;
  try {
    formatted = renderPlan(parsePlan(text));
  } catch (error) {
    if (error instanceof PlanSyntaxError) {
      return { problems: [{ line: error.line, message: error.message }] };
    }
    throw error;
  }
  const problems = droppedLines(text, formatted);
  return problems.length ? { problems } : { text: formatted };
};

export const checkPlanText = (
  text: string,
  context: CheckContext
): { plan: Plan; problems: Problem[] } | { plan: null; problems: Problem[] } => {
  let plan: Plan;
  try {
    plan = parsePlan(text);
  } catch (error) {
    if (error instanceof PlanSyntaxError) {
      return { plan: null, problems: [{ line: error.line, message: error.message }] };
    }
    throw error;
  }
  const have = text.split('\n');
  const want = renderPlan(plan).split('\n');
  const index = want.findIndex((line, i) => have[i] !== line);
  if (index !== -1 || have.length !== want.length) {
    const at = index === -1 ? want.length - 1 : index;
    const expected =
      at === want.length - 1 ? 'the end of the file after a newline' : `"${want[at]}"`;
    return {
      plan: null,
      problems: [
        {
          line: at + 1,
          message: `not in its rendered form, expected ${expected}; run \`node ecosystem-qa/qa-plan.ts format <file>\` to write the plan in that form`,
        },
      ],
    };
  }
  return { plan, problems: checkPlan(plan, context) };
};
