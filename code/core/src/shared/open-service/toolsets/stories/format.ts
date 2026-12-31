import { sanitize } from 'storybook/internal/csf';

import { fitsAgentOutput } from '../../agent-output-limits.ts';
import type { ToolsetCtx } from '../../toolset-definition.ts';
import { getSkillCommand, getToolName } from '../../toolset-names.ts';
import type {
  ChangedStoriesOutput,
  FindByComponentOutput,
  PreviewStoriesOutput,
} from './definition.ts';

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural;
}

/**
 * Recovery nudge for the review exit ramp: agents asked for a review or to see stories end on
 * exactly this call, so the result itself has to contradict that while a step remains to recover in.
 */
function previewReviewNudge(ctx: ToolsetCtx): string {
  const reviewTool = getToolName(ctx)('review.create');
  return `These preview links are for iterating or sharing a specific story — they are not how a browse request or a requested review ends. The ${reviewTool} tool is available in this session: when the user (or the agent instructions of the project) asked for a review, or the user asked to see a set of stories, create the review with **${reviewTool}** and link that instead.`;
}

export function previewInstructions(
  stories: PreviewStoriesOutput['stories'],
  ctx: ToolsetCtx
): string | undefined {
  // An all-error result has nothing to curate or open, so the nudge only applies once a URL resolved.
  if (!stories.some((story) => 'previewUrl' in story)) {
    return undefined;
  }
  return previewReviewNudge(ctx);
}

/**
 * Splits a preview result into the text blocks a consumer shows.
 *
 * MCP renders one block per URL; the CLI adapter joins the blocks into one document.
 */
export function formatPreviewStories({ stories, instructions }: PreviewStoriesOutput): string[] {
  const blocks = stories.map((story) => ('error' in story ? story.error : story.previewUrl));
  return instructions ? [...blocks, instructions] : blocks;
}

function formatQuotedList(files: string[]): string {
  return files.map((file) => `\`${file}\``).join(', ');
}

function formatChangedFilesOutsideStories(
  {
    unreachableFiles,
    unreachableFilesTruncated,
    pendingFiles,
    unindexedStoryFiles,
    changedConfigFiles,
  }: ChangedStoriesOutput,
  ctx: ToolsetCtx
): string {
  const notes: string[] = [];
  if (pendingFiles.length > 0) {
    notes.push(
      `Change detection has not processed these changed files yet, although stories render them: ${formatQuotedList(pendingFiles)}. Pass them to \`${getToolName(ctx)('stories.findByComponent')}\` for their story IDs.`
    );
  }
  if (unindexedStoryFiles.length > 0) {
    notes.push(
      `Story files that are not in the story index yet: ${formatQuotedList(unindexedStoryFiles)}. A file written a moment ago takes a moment to index: pass it to \`${getToolName(ctx)('stories.findByComponent')}\` for its story IDs. If that finds none, check that the file has stories and matches the \`stories\` globs of the main config. Until it is indexed, the files it imports can show up below as unreachable.`
    );
  }
  if (changedConfigFiles.length > 0) {
    notes.push(
      `Changed files in the Storybook config directory, which can affect every story: ${formatQuotedList(changedConfigFiles)}.`
    );
  }
  if (unreachableFiles.length > 0) {
    const capped = unreachableFilesTruncated ? ` (first ${unreachableFiles.length} files)` : '';
    notes.push(
      `Coverage sanity check${capped}: the working tree also contains modified file(s) that aren't reachable from any story (no static import path connects them), so this result can miss stories they affect: ${formatQuotedList(unreachableFiles)}. A component: write its stories, or tell the user. A file used without an import, such as a CSS-variable token: pass the components that use it to \`${getToolName(ctx)('stories.findByComponent')}\`. Anything else, such as an app entry file: leave it out of the review. Never invent story IDs to fill the gap.`
    );
  }
  return notes.map((note) => `\n\n${note}`).join('');
}

type ChangedStory = ChangedStoriesOutput['stories'][number];

type ChangedStoryFile = {
  importPath: string;
  title: string;
  /** The nearest of its stories; `undefined` when no changed file was found to reach it. */
  distance: number | undefined;
  stories: ChangedStory[];
};

type DistanceLayer = { distance: number | undefined; files: ChangedStoryFile[] };

const STATUS_LABEL: Record<ChangedStory['statusValue'], string> = {
  'status-value:new': 'new',
  'status-value:modified': 'modified',
  'status-value:affected': 'related',
};

/** The story files of a change, nearest to the changed files first, then by story ID. */
function toDistanceLayers(stories: ChangedStory[]): DistanceLayer[] {
  const files = new Map<string, ChangedStoryFile>();
  for (const story of [...stories].sort((a, b) => a.storyId.localeCompare(b.storyId))) {
    let file = files.get(story.importPath);
    if (!file) {
      file = { importPath: story.importPath, title: story.title, distance: undefined, stories: [] };
      files.set(story.importPath, file);
    }
    file.stories.push(story);
    if (
      story.distance !== undefined &&
      (file.distance === undefined || story.distance < file.distance)
    ) {
      file.distance = story.distance;
    }
  }
  const layers = new Map<number | undefined, ChangedStoryFile[]>();
  for (const file of files.values()) {
    layers.set(file.distance, [...(layers.get(file.distance) ?? []), file]);
  }
  return [...layers]
    .map(([distance, layerFiles]) => ({ distance, files: layerFiles }))
    .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
}

function describeDistance(distance: number | undefined): string {
  switch (distance) {
    case undefined:
      return 'Distance unknown, no changed file was found to reach the story file';
    case 0:
      return 'Distance 0, the story file itself changed';
    case 1:
      return 'Distance 1, the story file imports a changed file';
    case 2:
      return 'Distance 2, one file sits between the story file and a changed file';
    default:
      return `Distance ${distance}, ${distance - 1} files sit between the story file and a changed file`;
  }
}

function describeLayer({ distance, files }: DistanceLayer): string {
  const storyCount = files.reduce((total, file) => total + file.stories.length, 0);
  return `${describeDistance(distance)} (${files.length} story ${pluralize(files.length, 'file')}, ${storyCount} ${pluralize(storyCount, 'story', 'stories')})`;
}

/** The status every story of the file has, or `undefined` when they differ. */
function sharedStatus({ stories }: ChangedStoryFile): ChangedStory['statusValue'] | undefined {
  const [first] = stories;
  return stories.every((story) => story.statusValue === first.statusValue)
    ? first.statusValue
    : undefined;
}

/** `, new` or `, modified` for a story file whose stories all are; related is the unmarked case. */
function statusTag(file: ChangedStoryFile): string {
  const status = sharedStatus(file);
  return status && status !== 'status-value:affected' ? `, ${STATUS_LABEL[status]}` : '';
}

/**
 * A story file with all of its story IDs. The title and the path are said once per file, and a
 * story's name only where its ID does not spell it already.
 */
function formatStoryFileWithIds(file: ChangedStoryFile, detail = ''): string {
  const mixed = sharedStatus(file) === undefined;
  const lines = file.stories.map((story) => {
    const name = story.storyId.split('--')[1] === sanitize(story.name) ? '' : `: ${story.name}`;
    const status = mixed ? ` (${STATUS_LABEL[story.statusValue]})` : '';
    return `- \`${story.storyId}\`${name}${status}`;
  });
  return `${file.title} (\`${file.importPath}\`${detail}${statusTag(file)}):\n${lines.join('\n')}`;
}

function formatStoryFileWithoutIds(file: ChangedStoryFile): string {
  const count = file.stories.length;
  return `- \`${file.importPath}\`: ${file.title} (${count} ${pluralize(count, 'story', 'stories')}${statusTag(file)})`;
}

/** Accepts a story file as a result spelled it, without its leading `./`, or as an absolute path. */
function matchesStoryFile(importPath: string, requested: string): boolean {
  const bare = importPath.replace(/^\.\//, '');
  const normalized = requested.replace(/\\/g, '/').replace(/^\.\//, '');
  return normalized === bare || normalized.endsWith(`/${bare}`);
}

function formatNextStep(data: ChangedStoriesOutput, ctx: ToolsetCtx, storyIds: string): string {
  const gapStories =
    data.unreachableFiles.length > 0 || data.unindexedStoryFiles.length > 0
      ? ' and any you found for the files listed above'
      : '';
  const skill = getSkillCommand(ctx)('ui-review');
  const openSkill = skill ? `run \`${skill}\` first if you have not yet, then ` : '';
  // Last, so output read through `tail` still ends on this step.
  return `\n\nNext: when the user (or the agent instructions of the project) asked for a review, or the user asked to see the stories of the change, ${openSkill}call **${getToolName(ctx)('review.create')}** curating ${storyIds}${gapStories}. A review shows the stories as they are when it is created, so an edit after it needs a new review; individual preview URLs do not replace it. A change with no visible effect, such as to a callback, tests or types, gets no review: say that nothing visible changed. This list covers your edits so far.`;
}

/** How to ask for the story IDs of chosen story files, as the active transport spells it. */
function describeStoryFilesCall(ctx: ToolsetCtx): string {
  const tool = getToolName(ctx)('stories.changed');
  return ctx.transport === 'cli'
    ? `run \`${tool} --storyFiles '["<story file>"]'\` with them`
    : `call \`${tool}\` again with \`storyFiles\` set to them`;
}

/** The story IDs of the story files an agent chose from a list without IDs. */
function formatChosenStoryFiles(
  data: ChangedStoriesOutput,
  ctx: ToolsetCtx,
  layers: DistanceLayer[],
  storyFiles: string[],
  summary: string
): string {
  const notes = formatChangedFilesOutsideStories(data, ctx);
  const chosen = layers
    .flatMap((layer) => layer.files)
    .filter((file) => storyFiles.some((requested) => matchesStoryFile(file.importPath, requested)));
  const unknown = storyFiles.filter(
    (requested) => !chosen.some((file) => matchesStoryFile(file.importPath, requested))
  );
  const unknownNote =
    unknown.length > 0
      ? `\n\nNot among the changed story files: ${formatQuotedList(unknown)}. Pass story files as \`${getToolName(ctx)('stories.changed')}\` lists them.`
      : '';
  if (chosen.length === 0) {
    return `${summary}${unknownNote}${notes}`;
  }

  const next = formatNextStep(data, ctx, 'these story IDs');
  const render = (listed: ChangedStoryFile[], left: ChangedStoryFile[]) => {
    const sections = listed.map((file) =>
      formatStoryFileWithIds(file, file.distance === undefined ? '' : `, distance ${file.distance}`)
    );
    const leftNote =
      left.length > 0
        ? `\n\nNot listed, because the result would be too long for you to read whole: ${formatQuotedList(left.map((file) => file.importPath))}. Ask for them in another call.`
        : '';
    return `${summary} The story IDs of ${listed.length} story ${pluralize(listed.length, 'file')}, nearest to the changed files first:\n\n${sections.join('\n\n')}${leftNote}${unknownNote}${notes}${next}`;
  };

  // The nearest file is always listed: an answer with no story IDs would leave the agent stuck.
  const listed = [chosen[0]];
  const left: ChangedStoryFile[] = [];
  for (const [position, file] of chosen.entries()) {
    if (position === 0) {
      continue;
    }
    // Counted with every later file named as left out, the longest this result can still get.
    if (fitsAgentOutput(render([...listed, file], [...left, ...chosen.slice(position + 1)]), ctx)) {
      listed.push(file);
    } else {
      left.push(file);
    }
  }
  return render(listed, left);
}

/**
 * Renders the changed stories for the agent of this call.
 *
 * Every story ID is listed, grouped by distance from the changed files, as long as the agent hands
 * a result of that length to its model whole. Nearest stories come first and the farthest last,
 * so an agent that deletes the middle of a long result loses neither the changed components nor
 * the pages that contain them. A longer result lists story files without story IDs instead, and
 * the agent asks for the IDs of the files it chooses with `storyFiles`.
 */
export function formatChangedStories(
  data: ChangedStoriesOutput,
  ctx: ToolsetCtx,
  { storyFiles }: { storyFiles?: string[] } = {}
): string {
  const { stories, counts } = data;
  const since = data.since === undefined ? '' : ` since \`${data.since}\``;
  if (stories.length === 0) {
    return `No new, modified, or related stories detected${since}.${formatChangedFilesOutsideStories(data, ctx)}`;
  }

  const summary = `Detected ${stories.length} changed stor${pluralize(stories.length, 'y', 'ies')}${since} (${counts.new} new, ${counts.modified} modified, ${counts.affected} related).`;
  const layers = toDistanceLayers(stories);
  if (storyFiles) {
    return formatChosenStoryFiles(data, ctx, layers, storyFiles, summary);
  }

  const notes = formatChangedFilesOutsideStories(data, ctx);
  const withIds = layers
    .map(
      (layer) =>
        `\n\n## ${describeLayer(layer)}\n\n${layer.files.map((file) => formatStoryFileWithIds(file)).join('\n\n')}`
    )
    .join('');
  const full = `${summary} Grouped by distance from the changed files, then by story file.${withIds}${notes}${formatNextStep(data, ctx, 'these story IDs')}`;
  if (fitsAgentOutput(full, ctx)) {
    return full;
  }

  const fileCount = layers.reduce((total, layer) => total + layer.files.length, 0);
  const intro = `${summary} They are in ${fileCount} story ${pluralize(fileCount, 'file')}, listed here without story IDs because the full list is too long for you to read whole. Choose the story files that belong in the review, then ${describeStoryFilesCall(ctx)} for their story IDs.`;
  const next = formatNextStep(data, ctx, 'the story IDs of the story files you chose');
  const listedLayers = new Set<DistanceLayer>();
  const render = () =>
    `${intro}${layers
      .map((layer) =>
        listedLayers.has(layer)
          ? `\n\n${describeLayer(layer)}:\n${layer.files.map(formatStoryFileWithoutIds).join('\n')}`
          : `\n\n${describeLayer(layer)}: story files not listed, the list is too long for you to read whole.`
      )
      .join('')}${notes}${next}`;
  // Nearest and farthest layers first, working inwards, so a list of story files that is itself
  // too long loses its middle distances.
  for (let low = 0, high = layers.length - 1; low <= high; low++, high--) {
    for (const layer of low === high ? [layers[low]] : [layers[low], layers[high]]) {
      listedLayers.add(layer);
      if (!fitsAgentOutput(render(), ctx)) {
        listedLayers.delete(layer);
      }
    }
  }
  return render();
}

function formatClippedTail(
  clipped: { count: number; distances: number[] },
  maxDistance: number
): string {
  const { distances } = clipped;
  const rangeText =
    distances.length === 1
      ? `distance ${distances[0]}`
      : `distances ${distances[0]}..${distances[distances.length - 1]}`;
  return `+${clipped.count} more ${pluralize(clipped.count, 'story', 'stories')} at ${rangeText} hidden by \`maxDistance: ${maxDistance}\``;
}

/** Renders one component's matches, bucketed by import-graph distance. */
export function serializeComponentSection(
  { componentPath, matches, clipped, pathNotFound }: FindByComponentOutput['results'][number],
  maxDistance: number
): string {
  if (pathNotFound) {
    return `${componentPath}: path does not exist on disk — re-check the path you sent.`;
  }

  // "No stories at all" and "the cap filtered everything out" need different follow-ups.
  if (matches.length === 0) {
    if (clipped && clipped.count > 0) {
      return `${componentPath}: no stories within \`maxDistance: ${maxDistance}\` — ${formatClippedTail(clipped, maxDistance)}.`;
    }
    return `${componentPath}: no stories found`;
  }

  const byDistance = new Map<number, FindByComponentOutput['results'][number]['matches']>();
  for (const match of matches) {
    const bucket = byDistance.get(match.distance) ?? [];
    bucket.push(match);
    byDistance.set(match.distance, bucket);
  }

  const distances = [...byDistance.keys()].sort((a, b) => a - b);
  const componentCount = new Set(matches.map((match) => match.title)).size;
  const bucketSummary = distances.map((d) => `d${d}=${byDistance.get(d)!.length}`).join(', ');
  const lines = [
    `${componentPath}:`,
    `→ ${matches.length} ${pluralize(matches.length, 'story', 'stories')} across ${componentCount} ${pluralize(componentCount, 'component')}, distances ${distances[0]}..${distances[distances.length - 1]} (${bucketSummary})`,
  ];

  for (const distance of distances) {
    lines.push(`distance ${distance}:`);
    for (const match of byDistance.get(distance)!) {
      lines.push(
        `  - \`${match.storyId}\`: ${match.title} / ${match.name} (\`${match.importPath}\`)`
      );
    }
  }

  if (clipped && clipped.count > 0) {
    lines.push(`  (${formatClippedTail(clipped, maxDistance)}.)`);
  }

  return lines.join('\n');
}

export function formatFindByComponent({ results, maxDistance }: FindByComponentOutput): string {
  return results.length === 0
    ? 'No component paths provided.'
    : results.map((result) => serializeComponentSection(result, maxDistance)).join('\n\n');
}
