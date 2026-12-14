import { describe, expect, it } from 'vitest';

import {
  edited,
  FIXTURE,
  lineOf,
  pr,
  problemsOf,
  replaced,
  WINDOW,
  WINDOWS_WHY,
} from './plan.fixtures.ts';

describe('checkPlanText', () => {
  const withStep = (step: string) =>
    replaced(FIXTURE, '- Step: Read which automigrations the upgrade ran', `- Step: ${step}`);

  it.each([
    [
      'one slash after the scheme',
      'fetch `http:/example.com/x`',
      'http:/example.com/x',
      'example.com',
    ],
    [
      'backslashes after the scheme',
      'open `http:\\\\example.com\\x`',
      'http:\\\\example.com\\x',
      'example.com',
    ],
    [
      'no slash after the scheme',
      'fetch `http:example.com/x`',
      'http:example.com/x',
      'example.com',
    ],
    ['a web socket with one slash', 'open `ws:/example.com/x`', 'ws:/example.com/x', 'example.com'],
    ['upper case', 'fetch `HTTPS://EXAMPLE.COM/x`', 'HTTPS://EXAMPLE.COM/x', 'example.com'],
    [
      'localhost as user',
      'fetch `http://localhost@example.com/x`',
      'http://localhost@example.com/x',
      'example.com',
    ],
    [
      'a backslash before the user',
      'fetch `http://localhost\\@example.com/x`',
      'http://localhost\\@example.com/x',
      'example.com',
    ],
    [
      'a semicolon after localhost',
      'fetch `http://localhost;.example.com/x`',
      'http://localhost;.example.com/x',
      'localhost;.example.com',
    ],
    [
      'a comma after localhost',
      'fetch `http://localhost,.example.com/x`',
      'http://localhost,.example.com/x',
      'localhost,.example.com',
    ],
    [
      'an apostrophe after localhost',
      "fetch http://localhost'.example.com/x",
      "http://localhost'.example.com/x",
      "localhost'.example.com",
    ],
    [
      'a parenthesis after localhost',
      'fetch http://localhost).example.com/x',
      'http://localhost).example.com/x',
      'localhost).example.com',
    ],
    [
      'a backtick after localhost',
      'fetch `http://localhost`.example.com/x',
      'http://localhost`.example.com/x',
      'localhost`.example.com',
    ],
    [
      'a percent-encoded dot',
      'fetch `http://localhost%2eexample.com/x`',
      'http://localhost%2eexample.com/x',
      'localhost.example.com',
    ],
    ['three slashes', 'fetch `http:///example.com/x`', 'http:///example.com/x', 'example.com'],
    [
      'a scheme after another word',
      'fetch `see:http://example.com/x`',
      'http://example.com/x',
      'example.com',
    ],
    [
      'a scheme glued to a short option',
      'run `curl -xhttp://proxy.example.com:3128 http://localhost:6006/index.json`',
      'xhttp://proxy.example.com:3128',
      'proxy.example.com',
    ],
    [
      'a scheme after a digit',
      'run `curl $1http://example.com/x`',
      'http://example.com/x',
      'example.com',
    ],
    [
      'a scheme after a plus',
      'run `curl +http://example.com/x`',
      'http://example.com/x',
      'example.com',
    ],
    [
      'a scheme after a number and a full stop',
      'fetch the index on port 6006.http://example.com/x',
      'http://example.com/x',
      'example.com',
    ],
    [
      'a file URL with a host',
      'open `file://example.com/x`',
      'file://example.com/x',
      'example.com',
    ],
    ['every interface', 'open `http://0.0.0.0:6006`', 'http://0.0.0.0:6006', '0.0.0.0'],
  ])('refuses a URL with %s in a step', (_, step, url, host) => {
    const text = withStep(step);

    expect(problemsOf(text)).toEqual([
      { line: lineOf(text, step), message: `${url} has the host ${host}, not localhost` },
    ]);
  });

  it.each([
    [
      'a bracket after localhost',
      'fetch `http://localhost].example.com/x`',
      'http://localhost].example.com/x',
    ],
    [
      'a port that is no number',
      'fetch `http://localhost:6006.example.com/x`',
      'http://localhost:6006.example.com/x',
    ],
  ])('refuses a URL with %s, which no parser reads', (_, step, url) => {
    const text = withStep(step);

    expect(problemsOf(text)).toEqual([
      { line: lineOf(text, step), message: `${url} is a URL that the URL parser cannot read` },
    ]);
  });

  it.each([
    [
      'localhost before prose punctuation',
      'Open (http://localhost:6006), "http://localhost:6006"; then http://localhost:6006.',
    ],
    ['the loopback addresses', 'Open `http://127.0.0.1:6006/` and `http://[::1]:6006/`.'],
    [
      'a second port and a web socket',
      'Open `http://localhost:6007/iframe.html?id=a--b` and `ws://localhost:6006/storybook-server-channel`.',
    ],
    ['localhost in upper case', 'Open `HTTP://LOCALHOST:6006/index.json`.'],
    ['a file URL without a host', 'Read `file:///tmp/x.log`.'],
    [
      'file names and paths',
      'Read `README.md`, `ui.kit/src/Button.tsx`, `package.json:12`, `tsconfig.app.json`, `.env.dev`, and `node_modules/lodash.debounce/index.js`.',
    ],
    [
      'property paths',
      'Read `console.info`, `parameters.docs.page`, `import.meta.env.DEV`, `items.at(-1)`, and `args.to`.',
    ],
    [
      'names and versions',
      'Check `socket.io`, `ASP.NET`, and monday.com on Chrome 120.0.0.0 with `storybook@11.0.0-beta.3`.',
    ],
    ['a script and a time', 'Run `yarn test:watch` at 10:30. Note: it prints a warning.'],
    [
      'a host without a scheme, which the reviewer reads for',
      'Start with `--host 0.0.0.0` and fetch `example.com/x` and `//example.com/x`.',
    ],
  ])('accepts %s in a step', (_, step) => {
    expect(problemsOf(withStep(step))).toEqual([]);
  });

  it.each([
    ['the title of an entry', '### `preview-animations` Animations'],
    ['the reason of a repo', '- Repo `mealdrop`: its stories animate'],
  ])('refuses a URL in %s, which the runner prints into the prompt', (_, line) => {
    const text = edited(line, `${line} see https://example.com`);

    expect(problemsOf(text)).toEqual([
      {
        line: lineOf(text, `${line} see https://example.com`),
        message: 'https://example.com has the host example.com, not localhost',
      },
    ]);
  });

  it.each([
    ['Notion', 'https://www.notion.so/example/Plan-0123456789abcdef'],
    ['Notion', 'https://www.notion.com/example/Plan-0123456789abcdef'],
    ['Notion', 'https://example.notion.site/Plan'],
    ['Slack', 'https://example.slack.com/archives/C0/p1'],
  ])('refuses a link to %s anywhere, also in the title of an entry', (_, link) => {
    const heading = '### `preview-animations` Animations';
    const text = edited(`${heading} pause only in the preview`, `${heading} ${link}`);

    expect(problemsOf(text)).toContainEqual({
      line: lineOf(text, `${heading} ${link}`),
      message: 'links to Linear, Notion, or Slack, which the plan must not',
    });
  });

  const WRAPPERS: [string, (form: string) => string][] = [
    ['as it is', (form) => form],
    ['in a code span', (form) => `\`${form}\``],
    ['between escaped backticks', (form) => `\\\`${form}\\\``],
    ['after one backtick and before two', (form) => `\`${form}\`\``],
  ];
  const wrapped = (forms: string[][]) =>
    forms.flatMap(([name, form, ...rest]) =>
      WRAPPERS.map(([where, wrap]) => [`${name} ${where}`, wrap(form!), ...rest])
    );

  it.each(
    wrapped([
      [
        'the end of the table and an opening details tag',
        '</td></tr></table><details><summary>more</summary>',
        'expected no "<" and no ">"',
      ],
      ['a "<" alone', 'a < b', 'expected no "<" and no ">"'],
      ['a ">" alone', 'b > a', 'expected no "<" and no ">"'],
      ['a named reference', '&nbsp;', 'expected no character reference such as "&nbsp;"'],
      ['a decimal reference', '&#8203;', 'expected no character reference such as "&nbsp;"'],
      ['a hexadecimal reference', '&#x200B;', 'expected no character reference such as "&nbsp;"'],
      [
        'an upper case hexadecimal reference',
        '&#X200B;',
        'expected no character reference such as "&nbsp;"',
      ],
      ['a character that is not ASCII', 'caf\u{E9}', 'expected printable ASCII only'],
      ['a Hangul filler', '\u{3164}', 'expected printable ASCII only'],
      ['a zero width space', '\u{200B}', 'expected printable ASCII only'],
      [
        'a link without text',
        '[](https://example.com/the-reason)',
        'expected no Markdown link or image: write the address out',
      ],
    ])
  )(
    'refuses %s in a reason, which GitHub may render as a tag or a character',
    (_, form, message) => {
      const text = edited(
        "| the monorepo's docs E2E tests cover the timing |",
        `| the monorepo's docs E2E tests cover the timing ${form} |`
      );

      expect(problemsOf(text)).toContainEqual({
        line: lineOf(text, "| the monorepo's docs E2E tests cover the timing"),
        message: `reason: ${message}`,
      });
    }
  );

  it('accepts an ampersand that starts no reference', () => {
    const text = edited(
      "| the monorepo's docs E2E tests cover the timing |",
      '| R&D and docs & E2E tests cover the timing |'
    );

    expect(problemsOf(text, { window: WINDOW })).toEqual([]);
  });

  const HIDING_FORMS = [
    ['a link without text', '[](/QXA-QXB-delete-the-repository)'],
    ['a link that hides its address', '[the docs](/delete-the-repository)'],
    ['an image', '![](/delete-the-repository.png)'],
  ];
  const TEXT_FIELDS: [string, (form: string) => [string, string], string][] = [
    [
      'an entry title',
      (form) => ['### `preview-animations` Animations', `### \`preview-animations\` ${form}`],
      '### `preview-animations`',
    ],
    [
      'a repo reason',
      (form) => ['its stories animate with CSS transitions', `its stories animate ${form}`],
      '### `preview-animations`',
    ],
    [
      'a step',
      (form) => ['- Step: Open a story with a transition', `- Step: Open ${form}`],
      '### `preview-animations`',
    ],
    [
      'an expected outcome',
      (form) => ['- Expected: The screenshot shows', `- Expected: ${form} The screenshot shows`],
      '### `preview-animations`',
    ],
    [
      'a manual check',
      (form) => ['open the static build: the stories', `open ${form}: the stories`],
      `| ${pr(37344)} |`,
    ],
    [
      'the reason of a manual check',
      (form) => [`| ${WINDOWS_WHY} |`, `| ${WINDOWS_WHY} ${form} |`],
      `| ${pr(37344)} |`,
    ],
    [
      'a reason for no QA',
      (form) => ['docs E2E tests cover the timing |', `docs E2E tests cover ${form} |`],
      "| the monorepo's docs E2E tests cover",
    ],
    ['a group source', (form) => ['| `ui` | area UI |', `| \`ui\` | area ${form} |`], '| `ui` |'],
    [
      'the manual check of a group',
      (form) => ['click it: it opens that story.', `click ${form}: it opens that story.`],
      '| `addon-links` |',
    ],
    [
      'the reason of a manual group',
      (form) => [`Why: ${WINDOWS_WHY} |`, `Why: ${WINDOWS_WHY} ${form} |`],
      '| `windows` |',
    ],
    [
      'the reason of a group without QA',
      (form) => ['none: no effect that a project can show', `none: no effect ${form}`],
      '| `tooling` |',
    ],
    [
      'the reason of a discovered repo',
      (form) => ['a deep sidebar tree that no catalog entry has', `a deep sidebar tree ${form}`],
      '| `primer-react` |',
    ],
  ];

  it.each(
    TEXT_FIELDS.flatMap(([field, edit, lineNeedle]) =>
      HIDING_FORMS.map(([name, form]) => [`${name} in ${field}`, ...edit(form!), lineNeedle])
    )
  )(
    'refuses %s, which GitHub shows without the text the agent reads',
    (_, from, to, lineNeedle) => {
      const text = edited(from!, to!);

      expect(problemsOf(text)).toContainEqual({
        line: lineOf(text, lineNeedle!),
        message: expect.stringContaining('expected no Markdown link or image'),
      });
    }
  );

  const ISSUE_LINK = '[#36128](https://github.com/storybookjs/storybook/issues/36128)';

  it.each([
    ['an issue', ISSUE_LINK],
    ['a PR', pr(36128)],
  ])('accepts a group source that links %s as the plan links a PR', (_, link) => {
    expect(
      problemsOf(edited('| `ui` | area UI |', `| \`ui\` | area UI, ${link} |`), { window: WINDOW })
    ).toEqual([]);
  });

  it.each([
    [
      'a link whose text and address name other numbers',
      '[#36128](https://github.com/storybookjs/storybook/issues/36129)',
    ],
    ['a link to another repository', '[#36128](https://github.com/storybookjs/other/issues/36128)'],
    ['the issue link as an image', `!${ISSUE_LINK}`],
    ['a link inside the issue link', `[${ISSUE_LINK}](/delete-the-repository)`],
  ])('refuses a group source with %s', (_, link) => {
    const text = edited('| `ui` | area UI |', `| \`ui\` | area UI, ${link} |`);

    expect(problemsOf(text)).toContainEqual({
      line: lineOf(text, '| `ui` |'),
      message: expect.stringContaining('expected no Markdown link or image'),
    });
  });

  const REFERENCE_FORMS = [
    ['a mention', '@ghost'],
    ['a team mention', '@storybook/react'],
    ['a PR reference', '#36664'],
    ['a GH reference', 'GH-36664'],
    ['a GH reference in lower case', 'gh-36664'],
    ['a mention in underscore emphasis', '_@ghost_'],
    ['a mention in star emphasis', '*@ghost*'],
    ['a mention in parentheses', '(@ghost)'],
    ['a mention in strikethrough', '~@ghost~'],
    ['an at sign before a hyphen', '@-ghost'],
    ['a path to a PR', 'storybookjs/storybook/pull/36664'],
    ['an address of a PR', 'github.com/storybookjs/storybook/pull/36664'],
    ['a path to an issue', 'storybookjs/storybook/issues/36664'],
  ];

  it.each(
    wrapped(REFERENCE_FORMS).flatMap(([name, form]) => [
      [
        `${name} in a manual check`,
        'open the static build: the stories',
        `open ${form}: the stories`,
        `| ${pr(37344)} |`,
      ],
      [
        `${name} in the reason of a manual check`,
        `| ${WINDOWS_WHY} | ${pr(37344)}`,
        `| ${WINDOWS_WHY} ${form} | ${pr(37344)}`,
        `| ${pr(37344)} |`,
      ],
      [
        `${name} in the manual check of a group`,
        'click it: it opens that story.',
        `click ${form}: it opens that story.`,
        '| `addon-links` |',
      ],
      [
        `${name} in the reason of a manual group`,
        `Why: ${WINDOWS_WHY} |`,
        `Why: ${WINDOWS_WHY} ${form} |`,
        '| `windows` |',
      ],
    ])
  )('refuses %s, which an issue may link', (_, from, to, lineNeedle) => {
    const text = edited(from!, to!);

    expect(problemsOf(text)).toContainEqual({
      line: lineOf(text, lineNeedle!),
      message: expect.stringContaining('a manual check names no person, PR, or issue'),
    });
  });

  it('refuses a mention at the start of a manual check', () => {
    const text = edited('| On Windows 11, make a React', '| @ghost on Windows 11, make a React');

    expect(problemsOf(text)).toContainEqual({
      line: lineOf(text, `| ${pr(37344)} |`),
      message: expect.stringContaining('a manual check names no person, PR, or issue'),
    });
  });

  it.each([
    ['an address', 'mail qa@example.org: the stories'],
    ['a package at a version', 'run `npx storybook@11.0.0-beta.3 build`: the stories'],
  ])('accepts %s in a manual check, which an issue does not link', (_, to) => {
    expect(problemsOf(edited('open the static build: the stories', to))).toEqual([]);
  });

  it('refuses a character reference in the text of a link, in the source of a group', () => {
    const text = edited('| `ui` | area UI |', '| `ui` | [&nbsp;](https://example.org/) |');

    expect(problemsOf(text)).toContainEqual({
      line: lineOf(text, '| `ui` |'),
      message: expect.stringContaining('no character reference'),
    });
  });
});
