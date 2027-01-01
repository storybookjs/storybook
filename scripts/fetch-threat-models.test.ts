import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { OUTPUT_DIR, assertGitIgnored, buildDocument, parsePageId } from './fetch-threat-models.ts';

const PAGE_ID = '11111111111141118111111111111111';
const PAGE_URL = `https://app.notion.com/p/${PAGE_ID}`;
const TOKEN = 'ntn_test_token_value';

const richText = (text: string) => [{ plain_text: text }];

function page(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    url: PAGE_URL,
    last_edited_time: '2026-12-01T10:00:00.000Z',
    properties: { Page: { type: 'title', title: richText('Threat Model for Storybook dev') } },
    ...overrides,
  };
}

const markdown = (text: string, unknown_block_ids: string[] = []) => ({
  object: 'page_markdown',
  markdown: text,
  truncated: unknown_block_ids.length > 0,
  unknown_block_ids,
});

type Route = (request: { url: URL; init: RequestInit }) => unknown;

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

const notFound = () =>
  json({ object: 'error', code: 'object_not_found', message: 'Could not find page.' }, 404);

function stubNotion(routes: Record<string, Route>) {
  const calls: { path: string; init: RequestInit }[] = [];
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const path = `${init.method ?? 'GET'} ${url.pathname.replace('/v1', '')}`;
    calls.push({ path, init });
    const route = routes[path];
    if (!route) {
      throw new Error(`Unexpected request: ${path}`);
    }
    const result = route({ url, init });
    return result instanceof Response ? result : json(result);
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parsePageId', () => {
  it.each([
    [`https://app.notion.com/p/${PAGE_ID}?pvs=204`],
    [`https://www.notion.so/acme/Threat-Model-for-Storybook-dev-${PAGE_ID}`],
    [`https://www.notion.so/11111111-1111-4111-8111-111111111111`],
    [`https://www.notion.so/acme/22222222222242228222222222222222?v=3333&p=${PAGE_ID}&pm=s`],
    [`https://acme.notion.site/Threat-Model-${PAGE_ID}`],
  ])('reads the page id from %s', (url) => {
    expect(parsePageId(url)).toBe(PAGE_ID);
  });

  it.each([
    ['not a url'],
    [`https://example.com/${PAGE_ID}`],
    [`https://notion.so.example.com/${PAGE_ID}`],
    ['https://www.notion.so/acme/Threat-Model'],
  ])('rejects %s', (url) => {
    expect(() => parsePageId(url)).toThrow(/Not a Notion page URL/);
  });
});

describe('buildDocument', () => {
  it('renders the page with a metadata header and a kebab-cased title as file name', async () => {
    const calls = stubNotion({
      [`GET /pages/${PAGE_ID}`]: () => page(),
      [`GET /pages/${PAGE_ID}/markdown`]: () => markdown('## Scope\n\nDev server only.'),
    });

    const document = await buildDocument(PAGE_URL, TOKEN);

    expect(document.filename).toBe('threat-model-for-storybook-dev.md');
    expect(document.warnings).toEqual([]);
    expect(document.content).toMatch(
      /^---\ntitle: "Threat Model for Storybook dev"\nsource: https:\/\/app\.notion\.com\/p\/1{8}.*\nlast-edited: 2026-12-01T10:00:00\.000Z\nfetched: \d{4}-\d\d-\d\dT.*Z\n---\n\n# Threat Model for Storybook dev\n\n## Scope\n\nDev server only\.\n$/
    );
    for (const { init } of calls) {
      expect(init.headers).toMatchObject({
        Authorization: `Bearer ${TOKEN}`,
        'Notion-Version': '2026-12-01',
      });
    }
  });

  it('asks for Notion-flavored markdown', async () => {
    let query = '';
    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () => page(),
      [`GET /pages/${PAGE_ID}/markdown`]: ({ url }) => {
        query = url.search;
        return markdown('Body');
      },
    });

    await buildDocument(PAGE_URL, TOKEN);

    expect(query).toBe('?markdown_version=v2');
  });

  it.each([
    ['threat-model-dev', 'threat-model-dev.md'],
    ['threat-model-dev.md', 'threat-model-dev.md'],
    ['Dev_Server.v2.MD', 'Dev_Server.v2.md'],
  ])('names the file after the markdown-filename property %s', async (value, expected) => {
    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () =>
        page({
          properties: {
            Page: { type: 'title', title: richText('Threat Model') },
            'markdown-filename': { type: 'rich_text', rich_text: richText(value) },
          },
        }),
      [`GET /pages/${PAGE_ID}/markdown`]: () => markdown('Body'),
    });

    expect((await buildDocument(PAGE_URL, TOKEN)).filename).toBe(expected);
  });

  it.each([
    ['../../.github/workflows/pwn'],
    ['nested/name'],
    ['..'],
    ['.gitignore'],
    ['name with spaces'],
    ['a..b'],
    ['back\\slash'],
  ])('rejects the markdown-filename property %s', async (value) => {
    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () =>
        page({
          properties: {
            Page: { type: 'title', title: richText('Threat Model') },
            'markdown-filename': { type: 'rich_text', rich_text: richText(value) },
          },
        }),
      [`GET /pages/${PAGE_ID}/markdown`]: () => markdown('Body'),
    });

    await expect(buildDocument(PAGE_URL, TOKEN)).rejects.toThrow(/must be a plain file name/);
  });

  it.each([
    ['Modèle de menaces: Storybook / dev', 'modele-de-menaces-storybook-dev.md'],
    ['../../etc/passwd', 'etc-passwd.md'],
    ['', `notion-${PAGE_ID}.md`],
    ['🔥', `notion-${PAGE_ID}.md`],
  ])('derives a file name from the title %j', async (title, expected) => {
    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () =>
        page({ properties: { Page: { type: 'title', title: richText(title) } } }),
      [`GET /pages/${PAGE_ID}/markdown`]: () => markdown('Body'),
    });

    expect((await buildDocument(PAGE_URL, TOKEN)).filename).toBe(expected);
  });

  it('expands inline databases into rows with properties, resolved relations, and bodies', async () => {
    const threats = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const remediations = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const threatId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const secondThreatId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const remediationId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const cursors: unknown[] = [];

    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () => page(),
      [`GET /pages/${PAGE_ID}/markdown`]: () =>
        markdown(
          [
            '## What can go wrong',
            `<database url="https://app.notion.com/p/7777" data-source-url="collection://${threats}" inline="true">\nThreat list\n</database>`,
            `<database url="https://app.notion.com/p/8888" data-source-url="collection://${remediations}" inline="true">\nRemediation list\n</database>`,
            '## Glossary',
          ].join('\n\n')
        ),
      [`POST /data_sources/${threats}/query`]: ({ init }) => {
        const { start_cursor } = JSON.parse(String(init.body));
        cursors.push(start_cursor);
        return start_cursor
          ? {
              results: [
                {
                  id: secondThreatId,
                  url: 'https://app.notion.com/p/threat-2',
                  properties: { Title: { type: 'title', title: richText('Plaintext traffic') } },
                },
              ],
              has_more: false,
              next_cursor: null,
            }
          : {
              results: [
                {
                  id: threatId,
                  url: 'https://app.notion.com/p/threat-1',
                  properties: {
                    CVSS: { type: 'number', number: 8.7 },
                    Vector: { type: 'rich_text', rich_text: [] },
                    Tags: { type: 'multi_select', multi_select: [{ name: 'network' }] },
                    Accepted: { type: 'checkbox', checkbox: false },
                    Remediations: {
                      type: 'relation',
                      relation: [
                        { id: remediationId },
                        { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff' },
                      ],
                      has_more: false,
                    },
                    Score: { type: 'formula', formula: { type: 'string', string: 'High' } },
                    ID: { type: 'unique_id', unique_id: { prefix: 'T', number: 1 } },
                    Title: { type: 'title', title: richText('Port grants channel access') },
                  },
                },
              ],
              has_more: true,
              next_cursor: 'cursor-2',
            };
      },
      [`POST /data_sources/${remediations}/query`]: () => ({
        results: [
          {
            id: remediationId,
            url: 'https://app.notion.com/p/remediation-1',
            properties: {
              Title: { type: 'title', title: richText('Framing policy') },
              Status: { type: 'status', status: { name: 'Done' } },
            },
          },
        ],
        has_more: false,
        next_cursor: null,
      }),
      [`GET /pages/${threatId}/markdown`]: () => markdown('Any LAN peer can connect.'),
      [`GET /pages/${secondThreatId}/markdown`]: () => markdown(''),
      [`GET /pages/${remediationId}/markdown`]: () => markdown('Decided in November.'),
    });

    const { content, warnings } = await buildDocument(PAGE_URL, TOKEN);

    expect(cursors).toEqual([undefined, 'cursor-2']);
    expect(warnings).toEqual([]);
    expect(content).toContain(
      [
        `<database url="https://app.notion.com/p/7777" data-source-url="collection://${threats}" inline="true">`,
        'Threat list',
        '<row url="https://app.notion.com/p/threat-1">',
        '<properties>',
        '{"Title":"Port grants channel access","CVSS":8.7,"Tags":["network"],"Accepted":false,"Remediations":["Framing policy","ffffffff-ffff-4fff-8fff-ffffffffffff"],"Score":"High","ID":"T-1"}',
        '</properties>',
        'Any LAN peer can connect.',
        '</row>',
        '<row url="https://app.notion.com/p/threat-2">',
        '<properties>',
        '{"Title":"Plaintext traffic"}',
        '</properties>',
        '</row>',
        '</database>',
      ].join('\n')
    );
    expect(content).toContain(
      [
        '<row url="https://app.notion.com/p/remediation-1">',
        '<properties>',
        '{"Title":"Framing policy","Status":"Done"}',
        '</properties>',
        'Decided in November.',
        '</row>',
      ].join('\n')
    );
    expect(content).toMatch(/<\/database>\n\n## Glossary\n$/);
  });

  it('leaves a database the integration cannot read as a reference and warns', async () => {
    const source = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const tag = `<database url="https://app.notion.com/p/7777" data-source-url="collection://${source}">Threat list</database>`;
    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () => page(),
      [`GET /pages/${PAGE_ID}/markdown`]: () => markdown(tag),
      [`POST /data_sources/${source}/query`]: notFound,
    });

    const { content, warnings } = await buildDocument(PAGE_URL, TOKEN);

    expect(content).toContain(tag);
    expect(warnings).toEqual([expect.stringContaining('https://app.notion.com/p/7777')]);
  });

  it('splices in subtrees that the first response left out', async () => {
    const blockId = 'abababab-abab-4bab-8bab-abababababab';
    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () => page(),
      [`GET /pages/${PAGE_ID}/markdown`]: () =>
        markdown(
          `- Parent\n\t<unknown url="${PAGE_URL}#${blockId.replaceAll('-', '')}" alt="toggle"/>\n\nAfter`,
          [blockId]
        ),
      [`GET /pages/${blockId}/markdown`]: () => markdown('- Child $1\n- Sibling'),
    });

    const { content, warnings } = await buildDocument(PAGE_URL, TOKEN);

    expect(content).toContain('- Parent\n\t- Child $1\n\t- Sibling\n\nAfter');
    expect(warnings).toEqual([]);
  });

  it('keeps the placeholder and warns when a left-out subtree is not shared', async () => {
    const blockId = 'abababab-abab-4bab-8bab-abababababab';
    const placeholder = `<unknown url="${PAGE_URL}#${blockId.replaceAll('-', '')}" alt="page"/>`;
    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () => page(),
      [`GET /pages/${PAGE_ID}/markdown`]: () => markdown(`Before\n\n${placeholder}`, [blockId]),
      [`GET /pages/${blockId}/markdown`]: notFound,
    });

    const { content, warnings } = await buildDocument(PAGE_URL, TOKEN);

    expect(content).toContain(placeholder);
    expect(warnings).toEqual([expect.stringContaining(blockId)]);
  });

  it('waits and retries when Notion rate limits a request', async () => {
    let attempts = 0;
    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () => {
        attempts += 1;
        return attempts === 1
          ? json({ object: 'error', code: 'rate_limited' }, 429, { 'Retry-After': '0' })
          : page();
      },
      [`GET /pages/${PAGE_ID}/markdown`]: () => markdown('Body'),
    });

    await expect(buildDocument(PAGE_URL, TOKEN)).resolves.toMatchObject({
      filename: 'threat-model-for-storybook-dev.md',
    });
    expect(attempts).toBe(2);
  });

  it('explains how to share a page the integration cannot see', async () => {
    stubNotion({ [`GET /pages/${PAGE_ID}`]: notFound });

    await expect(buildDocument(PAGE_URL, TOKEN)).rejects.toThrow(/shared with the integration/);
  });

  it('never puts the token in an error message', async () => {
    stubNotion({
      [`GET /pages/${PAGE_ID}`]: () =>
        json({ object: 'error', code: 'unauthorized', message: 'API token is invalid.' }, 401),
    });

    const error = await buildDocument(PAGE_URL, TOKEN).catch((reason) => reason);

    expect(error.message).toContain('401');
    expect(error.message).not.toContain(TOKEN);
  });
});

describe('assertGitIgnored', () => {
  it('accepts a file in the threat models directory', async () => {
    await expect(assertGitIgnored(join(OUTPUT_DIR, 'threat-model.md'))).resolves.toBeUndefined();
  });

  it('rejects a path that git would track', async () => {
    await expect(assertGitIgnored(join(import.meta.dirname, 'threat-model.md'))).rejects.toThrow(
      /Refusing to write/
    );
  });
});

describe('threat models directory', () => {
  it('holds no file tracked by git', () => {
    const tracked = execFileSync('git', ['ls-files', '--', OUTPUT_DIR], { encoding: 'utf8' });

    expect(tracked).toBe('');
  });
});
