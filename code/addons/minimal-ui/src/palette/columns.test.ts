import { describe, expect, it } from 'vitest';

import type { API_IndexHash } from 'storybook/internal/types';

import { type Direction, type Position, createBrowser, move } from './columns.ts';
import { getEntryItems } from './search.ts';

const leaf = (id: string, name: string, type = 'story', children?: string[]) => ({
  type,
  subtype: 'story',
  id,
  name,
  parent: id.split('--')[0],
  children,
});

const index = {
  app: { type: 'root', id: 'app', name: 'App', children: ['app-intro', 'app-nav', 'app-pages'] },
  'app-intro': { type: 'docs', id: 'app-intro', name: 'Intro', parent: 'app' },
  'app-nav': { type: 'group', id: 'app-nav', name: 'Nav', parent: 'app', children: ['menu'] },
  menu: {
    type: 'component',
    id: 'menu',
    name: 'Menu',
    parent: 'app-nav',
    children: ['menu--docs', 'menu--open'],
  },
  'menu--docs': leaf('menu--docs', 'Docs', 'docs'),
  'menu--open': leaf('menu--open', 'Open', 'story', ['menu--open:closes']),
  'menu--open:closes': {
    ...leaf('menu--open:closes', 'closes'),
    subtype: 'test',
    parent: 'menu--open',
  },
  'app-pages': {
    type: 'group',
    id: 'app-pages',
    name: 'Pages',
    parent: 'app',
    children: ['app-pages-user'],
  },
  'app-pages-user': {
    type: 'group',
    id: 'app-pages-user',
    name: 'User',
    parent: 'app-pages',
    children: ['profile'],
  },
  profile: {
    type: 'component',
    id: 'profile',
    name: 'Profile',
    parent: 'app-pages-user',
    children: ['profile--default'],
  },
  'profile--default': leaf('profile--default', 'Default'),
} as unknown as API_IndexHash;

const create = (refs = {}, ownIndex: API_IndexHash | undefined = index) =>
  createBrowser({
    index: ownIndex,
    refs,
    entries: getEntryItems(ownIndex, refs),
    recent: [],
    commands: [],
  });

const getNames = (browser: ReturnType<typeof create>, position: Position) =>
  browser.getColumns(position).map(({ rows }) => rows.map(({ name }) => name));

describe('getPosition', () => {
  it('skips folders without a column of their own', () => {
    expect(create().getPosition('menu--open')).toEqual({
      path: ['app', 'menu', 'menu--open'],
      depth: 2,
    });
  });

  it('includes folders that hold folders', () => {
    expect(create().getPosition('profile--default').path).toEqual([
      'app',
      'app-pages',
      'profile',
      'profile--default',
    ]);
  });

  it('leads from a test to its component', () => {
    expect(create().getPosition('menu--open:closes').path).toEqual([
      'app',
      'menu',
      'menu--open:closes',
    ]);
  });

  it('starts at the first entry when nothing is open', () => {
    expect(create().getPosition(undefined).path).toEqual(['app', 'app-intro']);
  });

  it('leads into a composed Storybook', () => {
    const browser = create({ icons: { title: 'Icons', index } });
    const position = browser.getPosition('icons:menu--open');
    expect(position.path).toEqual(['ref:icons', 'icons:app', 'icons:menu', 'icons:menu--open']);
    expect(browser.getColumns(position).map(({ current }) => current)).toEqual([1, 0, 1, 1]);
  });
});

describe('getColumns', () => {
  it('lists the contents of each folder on the path', () => {
    const browser = create();
    expect(getNames(browser, browser.getPosition('menu--open'))).toEqual([
      ['App'],
      ['Intro', 'Menu', 'Pages'],
      ['Docs', 'Open', 'closes'],
    ]);
  });

  it('names the folder of a component and counts what is inside', () => {
    const [, { rows }] = create().getColumns({ path: ['app'], depth: 0 });
    expect(rows[1]).toMatchObject({ name: 'Menu', detail: 'Nav', count: 1 });
    expect(rows[2]).toMatchObject({ name: 'Pages', detail: undefined, count: 1 });
  });

  it('stops at a row that is gone', () => {
    const columns = create().getColumns({ path: ['app', 'gone', 'gone--story'], depth: 2 });
    expect(columns).toHaveLength(2);
    expect(columns[1].current).toBe(-1);
  });

  it('shows one empty column for an empty Storybook', () => {
    const browser = create({}, {});
    expect(getNames(browser, browser.getPosition(undefined))).toEqual([[]]);
  });
});

describe('move', () => {
  const browser = create();
  const moveAll = (start: Position, ...directions: Direction[]) =>
    directions.reduce(
      (position, direction) => move(browser.getColumns(position), position, direction),
      start
    );
  const start = browser.getPosition('menu--open');

  it('returns to the row it left', () => {
    expect(moveAll(start, 'left', 'left', 'right', 'right')).toEqual(start);
  });

  it('enters a column at its first row', () => {
    expect(moveAll(start, 'left', 'down', 'right').path).toEqual(['app', 'app-pages', 'profile']);
  });

  it('stays at the ends of a column', () => {
    expect(moveAll(start, 'down', 'down', 'down', 'right').path.at(-1)).toBe('menu--open:closes');
    expect(moveAll(start, 'start', 'up').path.at(-1)).toBe('menu--docs');
  });

  it('goes to the top of the column, then to the top of the first one', () => {
    expect(moveAll(start, 'start')).toEqual({ path: ['app', 'menu', 'menu--docs'], depth: 2 });
    expect(moveAll(start, 'start', 'start').depth).toBe(0);
  });
});
