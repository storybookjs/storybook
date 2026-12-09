import { isPlainObject } from 'es-toolkit/predicate';

import { logger } from 'storybook/internal/client-logger';
import {
  type ArgChanges,
  type PrintHole,
  type SnippetTemplate,
  fillTemplate,
  sliceTemplate,
  stripHoles,
} from '../../../../docs-tools/snippetTemplate.ts';
import type { Args } from 'storybook/internal/types';

import {
  prependImportToSnippet,
  readMarkup,
  selectMarkupForStory,
  selectSnippetForStory,
  selectWarningForStory,
  unescapeTemplateLiteral,
} from './snippet.ts';
import type { StoryDocsPayload } from './types.ts';

// Story ids whose renderer failed; filling runs on every args change, so each warns once.
const storiesWarnedAbout = new Set<string>();

// The args a story renders with before they are mapped, as the static snippet reads them, and
// those it is written with.
export type StoryArgs = { unmappedArgs: Args; initialArgs: Args };

/**
 * Whether a story's args changed, so its template fills. Never while
 * `features.experimentalLiveServerSnippets` is off: the snippet then stays static, as before live
 * snippets.
 */
export const storyArgsChanged = ({ args, unset = [] }: ArgChanges) =>
  liveSnippets() && (Object.keys(args).length > 0 || unset.length > 0);

const liveSnippets = () => Boolean(globalThis.FEATURES?.experimentalLiveServerSnippets);

// Whether the manager reads the args the preview renders with. The channel drops a function and
// the entries of a Map or Set, also inside an object or array, so the manager cannot see one the
// preview sets in place of the story's own: two Sets arrive as the same empty object.
export function argsReachManager({ unmappedArgs, initialArgs }: StoryArgs): boolean {
  return Object.keys({ ...initialArgs, ...unmappedArgs }).every(
    (key) =>
      unmappedArgs[key] === initialArgs[key] ||
      !(holdsLostValue(unmappedArgs[key]) || holdsLostValue(initialArgs[key]))
  );
}

function holdsLostValue(value: unknown, seen = new WeakSet<object>()): boolean {
  if (typeof value === 'function' || value instanceof Map || value instanceof Set) {
    return true;
  }
  if (typeof value !== 'object' || value === null || seen.has(value)) {
    return false;
  }
  seen.add(value);
  return Object.values(value).some((item) => holdsLostValue(item, seen));
}

// The channel sends a class instance, a Map or a Set as a plain object marked
// `__isClassInstance__`. As an instance of this class instead, it prints as the preview prints the
// original: a printer that prints no class instance fails, and `JSON.stringify` writes its fields.
class SentInstance {}

// Returns `value` itself unless it holds a marked object.
function restoreSentInstances(value: unknown, seen = new Set<object>()): unknown {
  if (
    typeof value !== 'object' ||
    value === null ||
    seen.has(value) ||
    !(Array.isArray(value) || isPlainObject(value))
  ) {
    return value;
  }
  seen.add(value);
  const marked = !Array.isArray(value) && value.__isClassInstance__ === true;
  const entries = Object.entries(value)
    .filter(([key]) => !marked || (key !== '__isClassInstance__' && key !== '__className__'))
    .map(([key, item]) => [key, restoreSentInstances(item, seen)] as const);
  if (!marked && entries.every(([key, item]) => item === (value as Args)[key])) {
    return value;
  }
  return Object.assign(
    Array.isArray(value) ? new Array(value.length) : marked ? new SentInstance() : {},
    Object.fromEntries(entries)
  );
}

// Resolves the display snippet for one story with its args filled into its template, and its
// `markup`, the part of it that draws the story. While the story still has the args it is written
// with, it is the static snippet. Either comes with the story's `warning`. Once the args changed, a
// snippet that cannot follow them is the static one with a warning that says so, naming the arg
// where it can. `live` says the snippet is the story's template with these args: it follows them.
// `narrow` is the markup for a place without room for 80 columns, where it differs.
export function selectLiveSnippetForStory(
  payload: StoryDocsPayload | undefined,
  storyId: string,
  changes: ArgChanges,
  printHole: PrintHole | undefined
): { snippet?: string; markup?: string; narrow?: string; warning?: string; live?: true } {
  const story = payload?.stories[storyId];
  const narrow = story?.formatted?.narrow;
  const staticSnippet = (reason?: string) => ({
    snippet: selectSnippetForStory(payload, storyId),
    markup: selectMarkupForStory(payload, storyId),
    ...(narrow && { narrow: stripHoles(narrow) }),
    warning:
      [selectWarningForStory(payload, storyId), reason].filter(Boolean).join(' ') || undefined,
  });
  if (!storyArgsChanged(changes)) {
    return {
      ...staticSnippet(),
      ...(liveSnippets() && story?.template !== undefined && LIVE),
      ...(story?.partial && PARTIAL),
    };
  }
  if (story?.snippet === undefined) {
    return staticSnippet();
  }
  const { snippet: written, template, markupRange, formatted } = story;
  if (template === undefined || printHole === undefined) {
    return staticSnippet(NOT_FOLLOWING);
  }
  const markupTemplate = markupRange
    ? sliceTemplate(template, markupRange.start, markupRange.end)
    : template;
  if (markupTemplate === undefined) {
    return staticSnippet(NOT_FOLLOWING);
  }
  const restored = { ...changes, args: restoreSentInstances(changes.args) as Args };
  const fill = (part: SnippetTemplate, print: PrintHole = printHole) =>
    fillTemplate(part, restored, print);
  // The formatted forms are the markup as it reads, out of its template literal: so are the values
  // written into them.
  const printRead: PrintHole = markupRange?.templateLiteral
    ? (hole, value) => unescapeTemplateLiteral(printHole(hole, value))
    : printHole;
  try {
    const snippet = fill(template);
    return {
      snippet: prependImportToSnippet(payload?.import, snippet),
      markup: formatted?.wide
        ? fill(formatted.wide, printRead)
        : markupRange
          ? readMarkup(fill(markupTemplate), written, markupRange)
          : snippet,
      ...(narrow && { narrow: fill(narrow, printRead) }),
      warning: story.warning,
      ...LIVE,
      ...(story.partial && PARTIAL),
    };
  } catch (error) {
    // By name: a renderer may bundle its own copy of the error class.
    if (error instanceof Error && error.name === 'UnprintableArgError') {
      return staticSnippet(error.message);
    }
    if (!storiesWarnedAbout.has(storyId)) {
      storiesWarnedAbout.add(storyId);
      logger.warn(`Could not fill the snippet of ${storyId} with its args: ${String(error)}`);
    }
    return staticSnippet(NOT_FOLLOWING);
  }
}

const NOT_FOLLOWING = 'The snippet does not follow the changed args.';
const LIVE = { live: true } as const;
const PARTIAL = { partial: true } as const;
