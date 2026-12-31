import type { ComponentTitle, Parameters, Path, StoryId, StoryName, Tag } from './csf.ts';

type ExportName = string;
type MetaId = string;

export interface StoriesSpecifier {
  /** When auto-titling, what to prefix all generated titles with (default: '') */
  titlePrefix?: string;
  /** Where to start looking for story files */
  directory: string;
  /**
   * What does the filename of a story file look like? (a glob, relative to directory, no leading
   * `./`) If unset, we use `** / *.@(mdx|stories.@(mdx|js|jsx|mjs|ts|tsx))` (no spaces)
   */
  files?: string;
}

export type StoriesEntry = string | StoriesSpecifier;

export type NormalizedStoriesSpecifier = Required<StoriesSpecifier> & {
  /*
   * Match the "importPath" of a file (e.g. `./src/button/Button.stories.js')
   * relative to the current working directory.
   */
  importPathMatcher: RegExp;
};

export interface IndexerOptions {
  makeTitle: (userTitle?: string) => string;
}

export interface IndexedStory {
  id: string;
  name: string;
  tags?: Tag[];
  parameters?: Parameters;
}
export interface IndexedCSFFile {
  meta: { id?: string; title?: string; tags?: Tag[] };
  stories: IndexedStory[];
}

/**
 * FIXME: This is a temporary type to allow us to deprecate the old indexer API. We should remove
 * this type and the deprecated indexer API in 8.0.
 */
type BaseIndexer = {
  /** A regular expression that should match all files to be handled by this indexer */
  test: RegExp;
};

/**
 * An indexer describes which filenames it handles, and how to index each individual file - turning
 * it into an entry in the index.
 */
export type Indexer = BaseIndexer & {
  /**
   * Indexes a file containing stories or docs.
   *
   * @param fileName The name of the file to index.
   * @param options {@link IndexerOptions} for indexing the file.
   * @returns A promise that resolves to an array of {@link IndexInput} objects.
   */
  createIndex: (fileName: string, options: IndexerOptions) => Promise<IndexInput[]>;
};

export interface BaseIndexEntry {
  id: StoryId;
  name: StoryName;
  title: ComponentTitle;
  tags?: Tag[];
  altNames?: string[];
  importPath: Path;
}
export type StoryIndexEntry = BaseIndexEntry & {
  type: 'story';
  subtype: 'story' | 'test';
  componentPath?: string;
  exportName?: string;
  parent?: StoryId; // exists only on tests
  parentName?: StoryName; // exists only on tests
};

/** An in-page navigation target within a rendered docs page. */
export interface DocsAnchor {
  /** The exact DOM element id of the anchor, e.g. the slug of a heading. */
  id: string;
  /** The human-readable text of the anchor, e.g. the heading text. */
  title: string;
}

export type DocsIndexEntry = BaseIndexEntry & {
  storiesImports: Path[];
  type: 'docs';
  /** Only present when the `experimentalSearchDocsHeadings` feature is enabled. */
  anchors?: DocsAnchor[];
};

export type IndexEntry = StoryIndexEntry | DocsIndexEntry;

export interface IndexInputStats {
  loaders?: boolean;
  play?: boolean;
  tests?: boolean;
  render?: boolean;
  storyFn?: boolean;
  mount?: boolean;
  beforeEach?: boolean;
  moduleMock?: boolean;
  globals?: boolean;
  factory?: boolean;
  tags?: boolean;
  userTags?: boolean;
}

/** The base input for indexing a story or docs entry. */
export type BaseIndexInput = {
  /** The file to import from e.g. the story file. Defaults to the fileName arg passed to createIndex */
  importPath?: Path;
  /** The raw path/package of the file that provides meta.component, if one exists */
  rawComponentPath?: Path;
  /** The name of the export to import. */
  exportName: ExportName;
  /** The name of the entry, auto-generated from {@link exportName} if unspecified. */
  name?: StoryName;
  /** The location in the sidebar, auto-generated from {@link importPath} if unspecified. */
  title?: ComponentTitle;
  /**
   * The custom id optionally set at `meta.id` if it needs to differ from the id generated via
   * {@link title}. If unspecified, the meta id will be auto-generated from {@link title}. If
   * specified, the meta in the CSF file _must_ have a matching id set at `meta.id`, to be correctly
   * matched.
   */
  metaId?: MetaId;
  /**
   * Tags for filtering entries in Storybook and its tools. For a story, these are the tags of the
   * meta followed by the tags of the story. Storybook adds the project tags.
   */
  tags?: Tag[];
  /** Other names the sidebar search also matches, set at `meta.altNames`. */
  altNames?: string[];
  /**
   * The tags of the meta alone, before any story adds or removes tags. Docs entries of the file take
   * their tags from here. If unspecified, they take the {@link tags} of the file's first entry.
   *
   * Optional only for backward compatibility with existing indexers. We strongly recommend that you
   * set it. A future major version of Storybook will require it.
   */
  metaTags?: Tag[];
  /**
   * The id of the entry, auto-generated from {@link title}/{@link metaId} and {@link exportName} if
   * unspecified. If specified, the story in the CSF file _must_ have a matching id set at
   * `parameters.__id`, to be correctly matched. Only use this if you need to override the
   * auto-generated id.
   */
  __id?: StoryId;
  /** Stats about language feature usage that the indexer can optionally report */
  __stats?: IndexInputStats;
};

/** The input for indexing a story entry. */
export type StoryIndexInput = BaseIndexInput & {
  type: 'story';
  subtype?: 'story' | 'test';
  parent?: StoryId; // exists only on tests
  parentName?: StoryName; // exists only on tests
};

/** The input for indexing a docs entry. */
export type DocsIndexInput = BaseIndexInput & {
  type: 'docs';
  /** Paths to story files that must be pre-loaded for this docs entry. */
  storiesImports?: Path[];
};

export type IndexInput = StoryIndexInput | DocsIndexInput;

export interface V3CompatIndexEntry extends Omit<StoryIndexEntry, 'type' | 'tags' | 'subtype'> {
  kind: ComponentTitle;
  story: StoryName;
  parameters: Parameters;
}

export interface StoryIndexV3 {
  v: number;
  stories: Record<StoryId, V3CompatIndexEntry>;
}

export interface StoryIndex {
  v: number;
  entries: Record<StoryId, IndexEntry>;
}
