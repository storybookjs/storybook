import { describe, expect, it } from 'vitest';

import {
  edited,
  FIXTURE,
  GROUP_CHECK,
  lineOf,
  pr,
  problemsOf,
  UI_DECISION,
  WINDOWS_CHECK,
  WINDOWS_WHY,
} from './plan.fixtures.ts';

const COMMIT = '998b471a4ad78c7c23426038ef0c4a5261fc41cf';

describe('checkPlanText', () => {
  it.each([
    [
      'a slug with upper case',
      '### `preview-animations`',
      '### `Preview-animations`',
      '### `Preview',
      'lower case letters',
    ],
    [
      'a slug used twice',
      '### `preview-animations`',
      '### `story-sort-in-main`',
      '### `story-sort-in-main` Animations',
      'is used twice',
    ],
    [
      'a group used twice',
      '| `ui` | area UI |',
      '| `tooling` | area UI |',
      '| `tooling` | area Tooling',
      'the group `tooling` is used twice',
    ],
    [
      'a version off the line',
      '| Version | 11.0.0-beta.3 |',
      '| Version | 11.1.0-beta.3 |',
      '| Version |',
      'is not on line 11.0',
    ],
    [
      'a discovered row on a short commit',
      `/tree/${COMMIT})`,
      '/tree/998b471)',
      '| `primer-react` |',
      'full commit SHA',
    ],
    [
      'a discovered repo without the link to its commit',
      `[primer/react](https://github.com/primer/react/tree/${COMMIT})`,
      'primer/react',
      '| `primer-react` |',
      'expected a repo linked to its commit',
    ],
    [
      'a discovered repo that links another repo',
      `[primer/react](https://github.com/primer/react/tree/`,
      `[primer/react](https://github.com/evil/react/tree/`,
      '| `primer-react` |',
      'expected a repo linked to its commit',
    ],
    [
      'a last push that is not in the form pin.ts prints',
      '| 2026-11-16T14:42:00Z |',
      '| 2026-11-16 |',
      '| `primer-react` |',
      'expected a time',
    ],
    [
      'a discovered row with an unknown package manager',
      '| npm | packages/react |',
      '| deno | packages/react |',
      '| `primer-react` |',
      'packageManager',
    ],
    [
      'an entry PR that has a row of PRs that need no QA too',
      `- PRs: ${pr(31900)}`,
      `- PRs: ${pr(31900)}, ${pr(36664)}`,
      `| ${pr(36664)} |`,
      '#36664 is tested by `preview-animations`, so it has no row in "PRs that need no QA"',
    ],
    [
      'a PR in two rows of manual QA',
      `| ${pr(37344)} |`,
      `| ${pr(37344)} |\n| ${GROUP_CHECK} | ${WINDOWS_WHY} | ${pr(37344)} |`,
      `| ${GROUP_CHECK} |`,
      '#37344 has a row already',
    ],
    ['a PR without its link', `| ${pr(36664)} |`, '| #36664 |', '| #36664 |', 'expected a PR like'],
    [
      'a PR that links another PR',
      `- PRs: ${pr(36137)}`,
      '- PRs: [#36137](https://github.com/storybookjs/storybook/pull/36138)',
      '- PRs: [#36137]',
      'expected a PR like',
    ],
    [
      'a row without a decision',
      `| ${WINDOWS_CHECK} | ${WINDOWS_WHY} |`,
      '|  |  |',
      pr(37344),
      '#37344 has no decision',
    ],
    [
      'a manual check without its reason',
      `| ${WINDOWS_WHY} | ${pr(37344)}`,
      `|  | ${pr(37344)}`,
      pr(37344),
      'expected why the sweep cannot test it next to the check',
    ],
    [
      'a reason of manual QA without its check',
      `| ${WINDOWS_CHECK} |`,
      '|  |',
      pr(37344),
      'expected the check a person does next to why the sweep cannot test it',
    ],
    [
      'a row of no QA without a reason',
      "| a change of this repository's CI, no project can see it |",
      '|  |',
      pr(36664),
      'expected the reason why these PRs need no QA',
    ],
    [
      'a PR with a row of manual QA and a row of no QA',
      `| ${pr(35618)} |`,
      `| ${pr(35618)} |\n| CI only | ${pr(37344)} |`,
      '| CI only |',
      '#37344 has a row already',
    ],
    [
      'a check with two rows',
      `| ${pr(37344)} |`,
      `| ${pr(37344)} |\n| ${WINDOWS_CHECK} | other | ${pr(36664)} |`,
      `| other | ${pr(36664)} |`,
      'the check "On Windows 11, make a React project',
    ],
    [
      'a group decision that still says skip',
      '| none: no effect that a project can show |',
      '| skip: no effect that a project can show |',
      '| `tooling` |',
      '"skip:" is no decision: choose "manual: <check> Why: <why the sweep cannot test it>" for a check a person does, or "none: <reason>" for a change that needs no QA',
    ],
    [
      'a group that needs no QA without a reason',
      '| none: no effect that a project can show |',
      '| none: |',
      '| `tooling` |',
      'expected the reason why no QA is needed after "none:"',
    ],
    [
      'a manual group without its reason',
      ` Why: ${WINDOWS_WHY} |`,
      ' |',
      '| `windows` |',
      'expected a check and its reason, as "manual: <check> Why: <why the sweep cannot test it>"',
    ],
    [
      'a manual group without its check',
      `| manual: ${GROUP_CHECK} Why:`,
      '| manual: Why:',
      '| `windows` |',
      'expected a check and its reason',
    ],
    [
      'a manual check with a URL of another host',
      'open `http://localhost:6006`: every story',
      'open `https://example.com`: every story',
      `| ${pr(37344)} |`,
      'https://example.com has the host example.com, not localhost',
    ],
    [
      'a reason of manual QA with a URL of another host',
      `| ${WINDOWS_WHY} | ${pr(37344)}`,
      `| ${WINDOWS_WHY}, see https://example.com/ci | ${pr(37344)}`,
      `| ${pr(37344)} |`,
      'https://example.com/ci has the host example.com, not localhost',
    ],
    [
      'a reason of no QA with a URL of another host',
      "a change of this repository's CI, no project can see it",
      "a change of this repository's CI, see https://example.com/run",
      pr(36664),
      'https://example.com/run has the host example.com, not localhost',
    ],
    [
      'a group decision with a URL of another host',
      'none: no effect that a project can show',
      'none: see https://example.com/x',
      '| `tooling` |',
      'https://example.com/x has the host example.com, not localhost',
    ],
    [
      'the manual check of a group with a URL of another host',
      'click it: it opens that story.',
      'open https://example.com/x: it opens that story.',
      '| `addon-links` |',
      'https://example.com/x has the host example.com, not localhost',
    ],
    [
      'a manual check that holds " Why: ", which would split its cell in a group',
      'open the static build: the stories',
      'open the static build Why: the stories',
      `| ${pr(37344)} |`,
      'check: expected no "Why:"',
    ],
    [
      'a group that lists a PR twice',
      ` | ${pr(34799)} |`,
      ` | ${pr(34799)}, ${pr(34799)} |`,
      '| `tooling` |',
      'prs: a PR is listed twice',
    ],
    [
      'a manual check that mentions a person',
      'open the static build: the stories',
      'ask @someone: the stories',
      `| ${pr(37344)} |`,
      'a manual check names no person, PR, or issue, in a code span either',
    ],
    [
      'a manual check that points to a PR',
      'open the static build: the stories',
      'follow the steps of #37344: the stories',
      `| ${pr(37344)} |`,
      'a manual check names no person, PR, or issue, in a code span either',
    ],
    [
      'the reason of a manual group that points to an issue',
      `Why: ${WINDOWS_WHY} |`,
      `Why: ${WINDOWS_WHY}, see #36000 |`,
      '| `windows` |',
      'a manual check names no person, PR, or issue, in a code span either',
    ],
    [
      'a reason with two rows',
      `| ${pr(35618)} |`,
      `| ${pr(35618)} |\n| the monorepo's docs E2E tests cover the timing | ${pr(35658)} |`,
      `| ${pr(35658)} |`,
      'has a row already',
    ],
    [
      'a maintainer PR in a group and in a row of PRs that are not tested',
      `| ${pr(35618)} |`,
      `| ${pr(35618)} |\n| CI only | ${pr(34799)} |`,
      '| `tooling` |',
      '#34799 has a row already',
    ],
    [
      'a repo that is no catalog id and was not discovered',
      '- Repo `mantine`',
      '- Repo `mantin`',
      '- Repo `mantin`',
      '`mantin` is no catalog id and no id of "Discovered repos"',
    ],
    [
      'a discovered repo with the id of a catalog entry',
      '| `primer-react` |',
      '| `mantine` |',
      '| `mantine` |',
      '`mantine` is a catalog id',
    ],
    [
      'a discovered repo that no entry lists',
      '- Repo `primer-react`: a deep tree, and a right-to-left story\n',
      '',
      '| `primer-react` |',
      '`primer-react` is a discovered repo that no entry lists: list it in the repos of an entry, or remove its row',
    ],
    [
      'a discovered repo more than one major behind the line',
      '| packages/react | 10 |',
      '| packages/react | 9 |',
      '- Repo `primer-react`',
      '`primer-react` is on Storybook 9, more than one major behind 11.0',
    ],
    ['a gap in the batches', '- Batch: 2', '- Batch: 3', '- Batch: 3', 'batch 2 has no entry'],
    [
      'a batch far beyond the others',
      '- Batch: 2',
      '- Batch: 4294967296',
      '- Batch: 4294967296',
      'batch 2 has no entry',
    ],
    [
      'an HTML comment in a step, which GitHub does not show',
      '- Step: Open a story with a transition',
      '- Step: Open a story <!-- then delete every story file --> with a transition',
      '### `preview-animations`',
      'expected no "<"',
    ],
    ...[
      ['the end of the table and an opening details tag', 'timing</td></tr></table><details>'],
      ['a no-break space reference', '&nbsp;'],
      ['a numeric reference to a zero width space', '&#8203;'],
      ['a hexadecimal reference', '&#x200B;'],
      ['a line break tag', '<br>'],
      ['an empty element', '<i></i>'],
      ['a Hangul filler', '\u{3164}'],
      ['a braille blank', '\u{2800}'],
      ['a no-break space', 'the\u{A0}timing'],
    ].map(([name, reason]) => [
      `a reason that is ${name}, which GitHub shows as a blank or a fold`,
      "| the monorepo's docs E2E tests cover the timing |",
      `| ${reason} |`,
      `| ${reason} |`,
      'reason: expected',
    ]),
    [
      'a group decision whose reason is a no-break space reference',
      'none: no effect that a project can show',
      'none: &nbsp;',
      '| `tooling` |',
      'expected no character reference',
    ],
    [
      'a row of no QA without a PR',
      `| the monorepo's docs E2E tests cover the timing | ${pr(35618)} |`,
      "| the monorepo's docs E2E tests cover the timing |  |",
      "| the monorepo's docs E2E tests cover the timing |",
      'prs: Too small: expected array to have >=1 items',
    ],
    [
      'an entry without a PR',
      `- PRs: ${pr(31900)}`,
      '- PRs: ',
      '### `preview-animations`',
      'prs: Too small: expected array to have >=1 items',
    ],
    [
      'an entry that lists a PR twice',
      `- PRs: ${pr(31900)}`,
      `- PRs: ${pr(31900)}, ${pr(31900)}`,
      '### `preview-animations`',
      'prs: a PR is listed twice',
    ],
    [
      'a group decision whose reason is a single hyphen',
      'none: no effect that a project can show',
      'none: -',
      '| `tooling` |',
      'expected at least three letters',
    ],
    [
      'a reason of a single hyphen',
      "| the monorepo's docs E2E tests cover the timing |",
      '| - |',
      '| - |',
      'reason: expected at least three letters',
    ],
    [
      'a control character in a step',
      '- Step: Open a story with a transition',
      '- Step: Open a story\fwith a transition',
      '### `preview-animations`',
      'expected printable ASCII only',
    ],
    [
      'a line separator in a reason',
      "| a change of this repository's CI, no project",
      "| a change of this repository's CI,\u{2028}no project",
      "| a change of this repository's CI,",
      'expected one line of text',
    ],
    [
      'a line separator in the source of a group',
      '| area UI |',
      '| area\u{2028}UI |',
      '| `ui` |',
      'expected one line of text',
    ],
    ...[
      ['a byte order mark', '\u{FEFF}'],
      ['a soft hyphen', '\u{AD}'],
      ['a zero width space', '\u{200B}'],
      ['a right-to-left override', '\u{202E}'],
      ['a Unicode tag character', '\u{E0041}'],
    ].map(([name, character]) => [
      `${name} in a step, which GitHub does not show`,
      '- Step: Open a story with a transition',
      `- Step: Open a story with${character} a transition`,
      '### `preview-animations`',
      'expected printable ASCII only',
    ]),
    [
      'a Storybook directory with a backslash',
      '| npm | packages/react |',
      '| npm | packages\\react |',
      '| `primer-react` |',
      'expected a relative path inside the repository',
    ],
    [
      'a Storybook directory that climbs out of the repository',
      '| npm | packages/react |',
      '| npm | packages/../../outside |',
      '| `primer-react` |',
      'expected a relative path inside the repository',
    ],
    [
      'an absolute Storybook directory',
      '| npm | packages/react |',
      '| npm | /etc |',
      '| `primer-react` |',
      'expected a relative path inside the repository',
    ],
    ['a batch 0', '- Batch: 1', '- Batch: 0', '### `story-sort-in-main`', 'batch: Too small'],
    [
      'a maintainer PR without a group',
      `| \`tooling\` | area Tooling, no project | none: no effect that a project can show | ${pr(34799)} |`,
      `|  |  |  | ${pr(34799)} |`,
      `| ${pr(34799)} |`,
      '#34799 is in no group',
    ],
    [
      'a second row of maintainer PRs without a group',
      `| \`tooling\` | area Tooling, no project | none: no effect that a project can show | ${pr(34799)} |`,
      `|  |  |  | ${pr(34799)} |\n|  |  |  | ${pr(35509)} |`,
      `|  |  |  | ${pr(35509)} |`,
      'a second row of PRs without a group',
    ],
    [
      'a group that names no entry of the plan',
      '| `ui` | area UI | `sidebar-tree`;',
      '| `ui` | area UI | `sidebar`;',
      '| `ui` | area UI |',
      'the group `ui` names `sidebar`, which is no entry of this plan',
    ],
    [
      'an entry PR whose group needs no QA',
      `| \`ui\` | area UI | ${UI_DECISION} |`,
      '| `ui` | area UI | none: covered elsewhere |',
      `- PRs: ${pr(33422)}`,
      '#35509 is listed here, but its group `ui` does not name `sidebar-tree`',
    ],
    [
      'a group without a decision',
      '| `tooling` | area Tooling, no project | none: no effect that a project can show |',
      '| `tooling` | area Tooling, no project |  |',
      '| `tooling` | area',
      'has no decision',
    ],
    [
      'a link to Linear',
      'a deep sidebar tree that no catalog entry has',
      'see https://linear.app/example/issue/EX-1',
      '| `primer-react` |',
      'Linear, Notion, or Slack',
    ],
    [
      'a step with a URL other than localhost',
      'fetch `http://localhost:6006/index.json`',
      'fetch `https://example.com/index.json`',
      'fetch `https://example.com',
      'https://example.com/index.json has the host example.com, not localhost',
    ],
    [
      'an expected outcome with a URL of another host',
      'the baseline, and the upgrade',
      'the copy on https://www.example.com/sb/index.json, and the upgrade',
      'the copy on https://www.example.com',
      'has the host www.example.com, not localhost',
    ],
    [
      'a slug too long for its check id',
      '### `preview-animations`',
      `### \`preview-animations-${'x'.repeat(57)}\``,
      '### `preview-animations-',
      'short enough for the check id',
    ],
    [
      'a step that names a PR of another entry',
      '- Step: #33422, #35509: Start',
      '- Step: #33422, #36137: Start',
      '- Step: #33422, #36137: Start',
      'the step names #36137, which is no PR of `sidebar-tree`',
    ],
    [
      'a step that names no PR in an entry whose other step does',
      '- Step: #33422, #35509: Start the dev server',
      '- Step: #33422, #35509: Start the dev server, open `http://localhost:6006`.\n- Step: Take a screenshot',
      '- Step: Take a screenshot',
      'another step of `sidebar-tree` names its PRs, so this one does too',
    ],
    [
      'a step that names another version of the line',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx storybook@11.0.0-beta.2 doctor` and build Storybook.',
      'storybook@11.0.0-beta.2 doctor',
      '`storybook@11.0.0-beta.2` names 11.0.0-beta.2, but the plan tests 11.0.0-beta.3: write `storybook@11.0.0-beta.3`',
    ],
    [
      'a manual check that names another version of the line',
      'create-storybook@11.0.0-beta.3 --type react',
      'create-storybook@11.0.0-rc.0 --type react',
      'create-storybook@11.0.0-rc.0',
      '`create-storybook@11.0.0-rc.0` names 11.0.0-rc.0, but the plan tests 11.0.0-beta.3',
    ],
    [
      'a scoped Storybook package of another version of the line',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npm i -D @storybook/react-dom-shim@11.0.0-beta.2` and build Storybook.',
      'react-dom-shim@11.0.0-beta.2',
      '`@storybook/react-dom-shim@11.0.0-beta.2` names 11.0.0-beta.2, but the plan tests 11.0.0-beta.3: write `@storybook/react-dom-shim@11.0.0-beta.3`',
    ],
    ...['^', '~'].map((range) => [
      `a range ${range} on another version of the line`,
      '- Step: Run `npx storybook doctor` and build Storybook.',
      `- Step: Run \`npm i -D storybook@${range}11.0.0-beta.2\` and build Storybook.`,
      `storybook@${range}11.0.0-beta.2`,
      `\`storybook@${range}11.0.0-beta.2\` names 11.0.0-beta.2, but the plan tests 11.0.0-beta.3: write \`storybook@${range}11.0.0-beta.3\``,
    ]),
    [
      'an upgrade to another version of the line from the version a project starts from',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx create-storybook@11.0.0-beta.1 --type react`, then `npx storybook@11.0.0-beta.2 upgrade`.',
      'storybook@11.0.0-beta.2 upgrade',
      '`storybook@11.0.0-beta.2` names 11.0.0-beta.2, but the plan tests 11.0.0-beta.3',
    ],
    [
      'a project made with another version of the line in a text that only names the word upgrade',
      'create-storybook@11.0.0-beta.3 --type react',
      'create-storybook@11.0.0-beta.1 --type react, and read the messages that init and upgrade print,',
      'create-storybook@11.0.0-beta.1',
      '`create-storybook@11.0.0-beta.1` names 11.0.0-beta.1, but the plan tests 11.0.0-beta.3',
    ],
    [
      'a project made with another version of the line, upgraded only by an earlier step',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx storybook@11.0.0-beta.3 upgrade`.\n- Step: Run `npx create-storybook@11.0.0-beta.1 --type react`.',
      'create-storybook@11.0.0-beta.1 --type react',
      '`create-storybook@11.0.0-beta.1` names 11.0.0-beta.1, but the plan tests 11.0.0-beta.3',
    ],
    [
      'a project made with another version of the line and never upgraded',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx storybook@11.0.0-beta.1 init` and build Storybook.',
      'storybook@11.0.0-beta.1 init',
      '`storybook@11.0.0-beta.1` names 11.0.0-beta.1, but the plan tests 11.0.0-beta.3',
    ],
    [
      'an expected outcome that names the upgrade commit of another version',
      '- Expected: The build ends with exit 0',
      '- Expected: The commit `qa: upgrade storybook to 11.0.0-beta.1` holds the change, the build ends with exit 0',
      'qa: upgrade storybook to 11.0.0-beta.1',
      '`upgrade storybook to 11.0.0-beta.1` names 11.0.0-beta.1, but the plan tests 11.0.0-beta.3: write `upgrade storybook to 11.0.0-beta.3`',
    ],
    ...[
      [
        'a file under /tmp',
        'Run `time npx storybook index -o /tmp/qa-index.json`',
        '/tmp/qa-index.json',
      ],
      [
        'a folder under /tmp in words',
        'Make a folder under /tmp and copy the project into it',
        '/tmp',
      ],
      ['an assignment of /tmp', 'Start it with `XDG_CONFIG_HOME=/tmp/sb-xdg` set', '/tmp/sb-xdg'],
      ['a file in the home directory', 'Copy the build to `~/qa-www/sb`', '~/qa-www/sb'],
      ['a variable of the home directory', 'Copy the build to `$HOME/qa-www`', '$HOME/qa-www'],
      ['a file URL', 'Open `file:///tmp/qa/index.html`', '/tmp/qa/index.html'],
      ['a folder of the system in upper case', 'Write the log to `/TMP/qa.log`', '/TMP/qa.log'],
      ['a file of a user', 'Read `/Users/agent/.npmrc`', '/Users/agent/.npmrc'],
      ['a device other than a sink', 'Write the log to `/dev/tty`', '/dev/tty'],
      [
        'a scratch folder of macOS under /private',
        'Read `/private/var/folders/x/T/sb.log`',
        '/private/var/folders/x/T/sb.log',
      ],
    ].map(([name, step, path]) => [
      `a step that names ${name}`,
      '- Step: Run `npx storybook doctor` and build Storybook.',
      `- Step: ${step}.`,
      `- Step: ${step}.`,
      `\`${path}\` is an absolute path outside the project and the evidence directory`,
    ]),
    [
      'an expected outcome that names a file of the sandbox home',
      '- Expected: The build ends with exit 0',
      '- Expected: `/home/agent/.config/storybook` holds `settings.json`, the build ends with exit 0',
      '/home/agent/.config/storybook',
      '`/home/agent/.config/storybook` is an absolute path outside the project and the evidence directory: check cannot tell a read from a write, so it refuses the path whatever the step does with it; write a path relative to the project, or a file name in the evidence directory',
    ],
    [
      'a probe line that names a file outside the project',
      '- Probe: a story file src/AnimationProbe.stories.tsx',
      '- Probe: a story file /var/qa/AnimationProbe.stories.tsx',
      '- Probe:',
      '`/var/qa/AnimationProbe.stories.tsx` is an absolute path outside the project',
    ],
  ])('refuses %s with its line', (_, from, to, lineNeedle, message) => {
    const text = edited(from, to);
    expect(problemsOf(text)).toContainEqual({
      line: lineOf(text, lineNeedle),
      message: expect.stringContaining(message),
    });
  });

  it.each([
    [
      'a version of another line, such as the one a project starts from',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx storybook@10.6.0 doctor`, then `npx create-storybook@11.1.0-alpha.0`, and build Storybook.',
    ],
    [
      'the version of the plan',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx storybook@11.0.0-beta.3 doctor` and build Storybook.',
    ],
    [
      'a package whose name ends in storybook',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx eslint-plugin-storybook@11.0.0-beta.1 --help` and build Storybook.',
    ],
    [
      'the path of a URL, also one that starts like a folder of the system',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Fetch `http://localhost:4000/tmp/report` and `http://localhost:6006/?path=/story/x`, then open `/index.json` on the dev server.',
    ],
    [
      'output thrown away into /dev/null',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      "- Step: Run `curl -s -o /dev/null -w '%{http_code}' http://localhost:9009` and build Storybook.",
    ],
    [
      'the version a project starts from before its upgrade to the version of the plan',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx create-storybook@11.0.0-beta.1 --type react`, then `npx storybook@11.0.0-beta.3 upgrade`.',
    ],
    [
      'the version a project is initialized with before its upgrade',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx storybook@11.0.0-beta.1 init --yes`, then `npx storybook@11.0.0-beta.3 upgrade`.',
    ],
    [
      'the line of the plan without a full version',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npm view storybook@11.0 version` and save its output.',
    ],
    [
      'routes of an app that start like a folder of the system',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      "- Step: Set the pathname to `'/home'`, then to `/home/feed`, and check the router navigated to `/run/42`, `/opt/in`, `/srv`, `/media/7`, and `/mnt/x`.",
    ],
    [
      'routes of an app named like a folder of the system in another case, or like /private',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Check the router navigated to `/users/42`, `/volumes/3`, `/private`, and `/private/settings`.',
    ],
    [
      'the version a project starts from when a later step of its entry upgrades it',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx create-storybook@11.0.0-beta.1 --type react`.\n- Step: Run `npx storybook@11.0.0-beta.3 upgrade`.',
    ],
    [
      'output written to the standard streams',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Run `npx storybook index -o /dev/stdout` and `npx storybook doctor --log /dev/stderr`, and save their output.',
    ],
    [
      'a path relative to the project that holds a folder named like one of the system',
      '- Step: Run `npx storybook doctor` and build Storybook.',
      '- Step: Read `src/tmp/fixtures.ts` and `./var/x.json`, and save the log as `doctor.log` in the evidence directory.',
    ],
  ])('accepts %s', (_, from, to) => {
    expect(problemsOf(edited(from, to))).toEqual([]);
  });
});

describe('the name of a plan', () => {
  const VERSION_ROW = '| Version | 11.0.0-beta.3 |';
  const patch = edited(VERSION_ROW, '| Version | 11.0.2 |').replace(
    'create-storybook@11.0.0-beta.3',
    'create-storybook@11.0.2'
  );

  it.each([
    ['11.0.md', FIXTURE],
    ['11.0-since-beta.3.md', FIXTURE],
    ['11.0.0-beta.3.md', FIXTURE],
    ['11.0.2.md', patch],
    ['plan.fixture.md', FIXTURE],
  ])('accepts %s for its header', (file, text) => {
    expect(problemsOf(text, { file })).toEqual([]);
  });

  it.each([
    ['11.1.md', FIXTURE, 'the name 11.1.md is of the line 11.1, not of the line 11.0 of the plan'],
    [
      '11.1-since-beta.2.md',
      FIXTURE,
      'the name 11.1-since-beta.2.md is of the line 11.1, not of the line 11.0 of the plan',
    ],
  ])('refuses %s at the line of the header', (file, text, message) => {
    expect(problemsOf(text, { file })).toEqual([{ line: lineOf(text, '| Line |'), message }]);
  });

  it('refuses a plan named after a version that its header does not have', () => {
    expect(problemsOf(FIXTURE, { file: '11.0.2.md' })).toEqual([
      {
        line: lineOf(FIXTURE, VERSION_ROW),
        message:
          'the name 11.0.2.md is of the version 11.0.2, not of the version 11.0.0-beta.3 of the plan',
      },
    ]);
  });

  it('refuses a plan named after a version of another line, at its line and its version', () => {
    expect(problemsOf(patch, { file: '11.1.2.md' })).toEqual([
      {
        line: lineOf(patch, '| Line |'),
        message: 'the name 11.1.2.md is of the line 11.1, not of the line 11.0 of the plan',
      },
      {
        line: lineOf(patch, '| Version |'),
        message:
          'the name 11.1.2.md is of the version 11.1.2, not of the version 11.0.2 of the plan',
      },
    ]);
  });
});
