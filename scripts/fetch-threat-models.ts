import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

import { esMain } from './utils/esmain.ts';

const REPO_ROOT = join(import.meta.dirname, '..');
export const OUTPUT_DIR = join(REPO_ROOT, '.agents', 'guidelines', 'threat-models');

const NOTION_API = 'https://api.notion.com/v1';
const NOTION_VERSION = '2026-12-01';
const NOTION_HOSTS = /(^|\.)notion\.(so|com|site)$/;
const FILENAME_PROPERTY = 'markdown-filename';
const MAX_ATTEMPTS = 5;

const USAGE = `Usage: NOTION_TOKEN=<token> node scripts/fetch-threat-models.ts <notion-page-url>...

Writes one markdown file per page into ${relative(REPO_ROOT, OUTPUT_DIR)}/, which git ignores.
NOTION_TOKEN is the secret of a Notion integration that has the "read content" capability
and that every page, including the databases it embeds, is shared with.`;

interface RichText {
  plain_text: string;
}

interface Named {
  id?: string;
  name?: string | null;
}

interface DateRange {
  start: string;
  end?: string | null;
}

// Formula and rollup results reuse this shape, with `type` naming the key that holds the value.
interface Property {
  type: string;
  title?: RichText[];
  rich_text?: RichText[];
  string?: string | null;
  number?: number | null;
  boolean?: boolean | null;
  checkbox?: boolean;
  url?: string | null;
  email?: string | null;
  phone_number?: string | null;
  created_time?: string;
  last_edited_time?: string;
  select?: Named | null;
  status?: Named | null;
  created_by?: Named;
  last_edited_by?: Named;
  multi_select?: Named[];
  people?: Named[];
  files?: Named[];
  date?: DateRange | null;
  relation?: { id: string }[];
  has_more?: boolean;
  unique_id?: { prefix?: string | null; number: number | null };
  formula?: Property;
  rollup?: Property;
  array?: Property[];
}

type PropertyValue = string | number | boolean | null | PropertyValue[];

interface Page {
  id: string;
  url: string;
  last_edited_time: string;
  properties: Record<string, Property>;
}

interface PageMarkdown {
  markdown: string;
  unknown_block_ids: string[];
}

interface QueryResult {
  results: Page[];
  has_more: boolean;
  next_cursor: string | null;
}

type Api = <T>(path: string, body?: unknown) => Promise<T>;

class NotionError extends Error {
  status: number;

  constructor(status: number, path: string, code = 'unknown_error', message = '') {
    const hint =
      status === 404 ? ' Check that the page is shared with the integration behind the token.' : '';
    super(`Notion answered ${status} ${code} for ${path}. ${message}${hint}`.trim());
    this.status = status;
  }
}

function createApi(token: string): Api {
  return async (path, body) => {
    for (let attempt = 1; ; attempt += 1) {
      const response = await fetch(`${NOTION_API}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Notion-Version': NOTION_VERSION,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (response.ok) {
        return response.json();
      }
      if ([429, 529].includes(response.status) && attempt < MAX_ATTEMPTS) {
        await sleep(Number(response.headers.get('retry-after') ?? 1) * 1000);
        continue;
      }
      const error = await response.json().catch(() => ({}));
      throw new NotionError(response.status, path, error.code, error.message);
    }
  };
}

const withoutDashes = (id: string) => id.replaceAll('-', '');

export function parsePageId(input: string) {
  const idAtEnd = (text?: string | null) =>
    text &&
    withoutDashes(text)
      .match(/[0-9a-f]{32}$/i)?.[0]
      .toLowerCase();

  const url = URL.canParse(input) ? new URL(input) : undefined;
  // A page opened as a side peek of a database keeps the database id in the path and its own in `p`.
  const id =
    url &&
    NOTION_HOSTS.test(url.hostname) &&
    (idAtEnd(url.searchParams.get('p')) || idAtEnd(url.pathname.split('/').at(-1)));
  if (!id) {
    throw new Error(`Not a Notion page URL: ${input}`);
  }
  return id;
}

const plainText = (richText: RichText[] = []) => richText.map((part) => part.plain_text).join('');

function propertyValue(property: Property, titles: Map<string, string>): PropertyValue {
  const names = (items: Named[] = []) => items.map((item) => item.name ?? item.id ?? '');

  switch (property.type) {
    case 'title':
      return plainText(property.title);
    case 'rich_text':
      return plainText(property.rich_text);
    case 'string':
      return property.string ?? null;
    case 'number':
      return property.number ?? null;
    case 'boolean':
      return property.boolean ?? null;
    case 'checkbox':
      return property.checkbox ?? null;
    case 'url':
      return property.url ?? null;
    case 'email':
      return property.email ?? null;
    case 'phone_number':
      return property.phone_number ?? null;
    case 'created_time':
      return property.created_time ?? null;
    case 'last_edited_time':
      return property.last_edited_time ?? null;
    case 'select':
      return property.select?.name ?? null;
    case 'status':
      return property.status?.name ?? null;
    case 'created_by':
      return names([property.created_by ?? {}])[0];
    case 'last_edited_by':
      return names([property.last_edited_by ?? {}])[0];
    case 'multi_select':
      return names(property.multi_select);
    case 'people':
      return names(property.people);
    case 'files':
      return names(property.files);
    case 'date':
      return property.date
        ? [property.date.start, property.date.end].filter(Boolean).join('/')
        : null;
    case 'relation':
      return (property.relation ?? []).map(({ id }) => titles.get(id) ?? id);
    case 'unique_id':
      return property.unique_id?.prefix
        ? `${property.unique_id.prefix}-${property.unique_id.number}`
        : (property.unique_id?.number ?? null);
    case 'formula':
      return property.formula ? propertyValue(property.formula, titles) : null;
    case 'rollup':
      return property.rollup ? propertyValue(property.rollup, titles) : null;
    case 'array':
      return (property.array ?? []).map((item) => propertyValue(item, titles));
    default:
      return null;
  }
}

function titleOf(page: Page) {
  const title = Object.values(page.properties).find((property) => property.type === 'title');
  return plainText(title?.title).trim();
}

function filenameFor(page: Page) {
  const property = page.properties[FILENAME_PROPERTY];
  const preferred = property && propertyValue(property, new Map());
  if (preferred) {
    const name = String(preferred).trim().replace(/\.md$/i, '');
    // The name comes from Notion and is joined to a path: it must not be able to leave the directory.
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes('..')) {
      throw new Error(
        `The ${FILENAME_PROPERTY} property of ${page.url} must be a plain file name made of letters, digits, ".", "_" and "-", got ${JSON.stringify(preferred)}`
      );
    }
    return `${name}.md`;
  }

  const slug = titleOf(page)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || `notion-${withoutDashes(page.id)}`}.md`;
}

async function fetchMarkdown(api: Api, id: string, warnings: string[], seen = new Set<string>()) {
  seen.add(id);
  const page = await api<PageMarkdown>(`/pages/${id}/markdown?markdown_version=v2`);
  let { markdown } = page;

  for (const blockId of page.unknown_block_ids.filter((unknown) => !seen.has(unknown))) {
    let subtree: string;
    try {
      subtree = await fetchMarkdown(api, blockId, warnings, seen);
    } catch (error) {
      if (!(error instanceof NotionError && error.status === 404)) {
        throw error;
      }
      warnings.push(`Block ${blockId} is not shared with the integration and is missing`);
      continue;
    }
    const placeholder = new RegExp(
      `^([ \\t]*)<unknown [^>]*#${withoutDashes(blockId)}"[^>]*/>`,
      'm'
    );
    markdown = placeholder.test(markdown)
      ? markdown.replace(placeholder, (_, indent: string) => subtree.replace(/^(?=.)/gm, indent))
      : `${markdown}\n\n${subtree}`;
  }
  return markdown;
}

async function queryRows(api: Api, dataSourceId: string) {
  const rows: Page[] = [];
  let cursor: string | undefined;
  do {
    const result = await api<QueryResult>(`/data_sources/${dataSourceId}/query`, {
      page_size: 100,
      start_cursor: cursor,
    });
    rows.push(...result.results);
    cursor = result.has_more ? (result.next_cursor ?? undefined) : undefined;
  } while (cursor);
  return rows;
}

const DATABASE_TAG = /<database\b([^>]*)>([\s\S]*?)<\/database>/g;
const attribute = (attributes: string, name: string) =>
  attributes.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

// The markdown endpoint renders a database as a bare reference, so its rows are fetched and inlined.
async function expandDatabases(api: Api, markdown: string, warnings: string[]) {
  const databases = [];
  for (const [tag, attributes, title] of markdown.matchAll(DATABASE_TAG)) {
    const url = attribute(attributes, 'url');
    const dataSourceId = attribute(attributes, 'data-source-url')?.replace('collection://', '');
    try {
      if (!dataSourceId) {
        throw new NotionError(404, String(url));
      }
      databases.push({ tag, attributes, title, rows: await queryRows(api, dataSourceId) });
    } catch (error) {
      if (!(error instanceof NotionError && error.status === 404)) {
        throw error;
      }
      warnings.push(`Database ${url} could not be read and is left as a reference`);
    }
  }

  const titles = new Map(
    databases.flatMap(({ rows }) => rows.map((row) => [row.id, titleOf(row)] as const))
  );
  const expansions = new Map<string, string>();

  for (const { tag, attributes, title, rows } of databases) {
    const rendered = [];
    for (const row of rows) {
      const properties = Object.entries(row.properties)
        .sort(([, a], [, b]) => Number(b.type === 'title') - Number(a.type === 'title'))
        .map(([name, property]) => [name, propertyValue(property, titles)] as const)
        .filter(([, value]) => value !== null && String(value) !== '');
      if (Object.values(row.properties).some((property) => property.has_more)) {
        warnings.push(`Row ${row.url} lists only its first 25 related pages`);
      }
      const body = (await fetchMarkdown(api, row.id, warnings)).trim();
      rendered.push(
        `<row url="${row.url}">\n<properties>\n${JSON.stringify(Object.fromEntries(properties))}\n</properties>\n${body ? `${body}\n` : ''}</row>`
      );
    }
    expansions.set(
      tag,
      [`<database${attributes}>`, title.trim(), ...rendered, '</database>'].join('\n')
    );
  }

  return markdown.replace(DATABASE_TAG, (tag) => expansions.get(tag) ?? tag);
}

export async function buildDocument(url: string, token: string) {
  const api = createApi(token);
  const warnings: string[] = [];
  const id = parsePageId(url);

  const page = await api<Page>(`/pages/${id}`);
  const filename = filenameFor(page);
  const title = titleOf(page);
  const body = await expandDatabases(api, await fetchMarkdown(api, id, warnings), warnings);

  const content = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `source: ${page.url}`,
    `last-edited: ${page.last_edited_time}`,
    `fetched: ${new Date().toISOString()}`,
    '---',
    '',
    `# ${title}`,
    '',
    body.trim(),
    '',
  ].join('\n');

  return { url, filename, content, warnings };
}

export async function assertGitIgnored(path: string) {
  const ignored = await promisify(execFile)('git', ['check-ignore', '--quiet', '--', path], {
    cwd: REPO_ROOT,
  }).then(
    () => true,
    () => false
  );
  if (!ignored) {
    throw new Error(
      `Refusing to write ${path}: git does not ignore it, so a private threat model could be committed.`
    );
  }
}

async function main(urls: string[]) {
  const token = process.env.NOTION_TOKEN;
  if (urls.length === 0 || !token) {
    throw new Error(token ? USAGE : `NOTION_TOKEN is not set.\n\n${USAGE}`);
  }

  const documents = [];
  for (const url of urls) {
    documents.push(await buildDocument(url, token));
  }

  for (const { filename, url } of documents) {
    const clash = documents.find((other) => other.filename === filename && other.url !== url);
    if (clash) {
      throw new Error(`${url} and ${clash.url} would both be written to ${filename}`);
    }
    await assertGitIgnored(join(OUTPUT_DIR, filename));
  }

  await mkdir(OUTPUT_DIR, { recursive: true });
  for (const { filename, content, warnings } of documents) {
    const path = join(OUTPUT_DIR, filename);
    await writeFile(path, content);
    console.log(`${relative(REPO_ROOT, path)} (${Buffer.byteLength(content)} bytes)`);
    warnings.forEach((warning) => console.warn(`  warning: ${warning}`));
  }
}

if (esMain(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
