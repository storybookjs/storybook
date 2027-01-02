import { describe, expect, it } from 'vitest';

import type { API_IndexHash } from 'storybook/internal/types';

import { createSearch, getEntryItems, getTextParts } from './search.ts';

const index = {
  library: { type: 'root', id: 'library', name: 'Library', children: ['snapshotrow'] },
  snapshotrow: {
    type: 'component',
    id: 'snapshotrow',
    name: 'SnapshotRow',
    parent: 'library',
    children: ['snapshotrow--docs', 'snapshotrow--default'],
  },
  'snapshotrow--docs': {
    type: 'docs',
    id: 'snapshotrow--docs',
    name: 'Docs',
    parent: 'snapshotrow',
  },
  'snapshotrow--default': {
    type: 'story',
    subtype: 'story',
    id: 'snapshotrow--default',
    name: 'Default',
    parent: 'snapshotrow',
  },
} as unknown as API_IndexHash;

describe('getEntryItems', () => {
  it('lists components, stories and docs with the path to each', () => {
    expect(getEntryItems(index, {}).map(({ key, kind, path }) => ({ key, kind, path }))).toEqual([
      { key: 'snapshotrow', kind: 'component', path: ['Library'] },
      { key: 'snapshotrow--docs', kind: 'docs', path: ['Library', 'SnapshotRow'] },
      { key: 'snapshotrow--default', kind: 'story', path: ['Library', 'SnapshotRow'] },
    ]);
  });

  it('puts the title of a composed Storybook at the start of the path', () => {
    const [component] = getEntryItems({}, { icons: { title: 'Icons', index } });
    expect(component).toMatchObject({
      key: 'icons:snapshotrow',
      refId: 'icons',
      path: ['Icons', 'Library'],
    });
  });
});

describe('createSearch', () => {
  const search = createSearch(getEntryItems(index, {}));

  it('finds a name by the start of each of its words', () => {
    expect(search('sna ro')[0].key).toBe('snapshotrow');
  });

  it('finds a story by the name of its component', () => {
    expect(search('snapshotrow default').map(({ key }) => key)).toContain('snapshotrow--default');
  });

  it('finds nothing for an unrelated query', () => {
    expect(search('calendar')).toEqual([]);
  });
});

describe('getTextParts', () => {
  it('marks every word of the query', () => {
    expect(getTextParts('SnapshotRow', 'sna ro')).toEqual([
      { text: 'Sna', isMatch: true },
      { text: 'pshot', isMatch: false },
      { text: 'Ro', isMatch: true },
      { text: 'w', isMatch: false },
    ]);
  });

  it('marks nothing when the query matched something else', () => {
    expect(getTextParts('Default', 'button')).toEqual([{ text: 'Default', isMatch: false }]);
  });
});
