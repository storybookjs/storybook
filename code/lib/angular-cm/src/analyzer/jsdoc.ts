import type * as tsModule from 'typescript';
import type { DocgenTypeScript } from '@storybook/component-meta-typescript';

import type { JsDocTag } from '../types.ts';

const decorationStripped = (line: string): string | undefined =>
  line.match(/^[ \t]*\*(?!\*)[ \t]?(.*)$/)?.[1];

const indentWidth = (line: string): number => line.match(/^[ \t]*/)![0].length;

// TypeScript's own comment text treats the first `*` of an undecorated `**bold**` line as margin
// decoration and drops it, so the text is rebuilt from the source instead.
const cleanCommentText = (raw: string): string => {
  const lines = raw.split('\n').map((line) => line.replace(/\r$/, ''));
  const undecorated = lines
    .slice(1)
    .filter((line) => line.trim() !== '' && decorationStripped(line) === undefined);
  const margin = undecorated.length === 0 ? 0 : Math.min(...undecorated.map(indentWidth));
  const cleaned = lines.map((line, index) => {
    if (line.trim() === '') {
      return '';
    }
    const stripped = decorationStripped(line);
    if (stripped !== undefined) {
      return stripped;
    }
    return index === 0 ? line.replace(/^[ \t]+/, '') : line.slice(margin);
  });
  while (cleaned.length > 0 && cleaned[0] === '') {
    cleaned.shift();
  }
  return cleaned.join('\n');
};

const rawJsDocComment = (
  ts: DocgenTypeScript,
  sourceText: string,
  jsDoc: tsModule.JSDoc
): string => {
  const end = jsDoc.tags?.length ? jsDoc.tags[0].pos : jsDoc.end;
  return sourceText
    .slice(ts.getJSDocStart(jsDoc), end)
    .replace(/^\/\*\*/, '')
    .replace(/\*\/$/, '');
};

const rawTagComment = (
  ts: DocgenTypeScript,
  sourceText: string,
  tag: tsModule.JSDocTag
): string | undefined => {
  let start: number | undefined;
  const seeReference = ts.isJSDocSeeTag(tag) ? ts.getSeeTagReference(tag) : undefined;
  if (seeReference) {
    start = seeReference.pos;
  } else if (tag.comment !== undefined) {
    start = ts.getJSDocTagCommentStart(tag);
  }
  return start === undefined
    ? undefined
    : cleanCommentText(sourceText.slice(start, tag.end)).trimEnd();
};

// `description` and `rawdescription` both carry the same plain text; nothing downstream parses it
// as HTML, unlike the Markdown-rendered comments Compodoc produced.
//
// For a member an explicit `@description` wins over the text before it. For a class the text wins,
// which is how `core/docgen` describes one, so `tagWins` is false there.
export function getJsDocDescription(
  ts: DocgenTypeScript,
  node: tsModule.Node,
  tagWins = true
): { description?: string; rawdescription?: string } {
  const sourceText = node.getSourceFile().text;
  const jsDoc = ts
    .getJSDocCommentsAndTags(node)
    .filter((doc): doc is tsModule.JSDoc => ts.isJSDoc(doc))
    .at(-1);
  let text =
    jsDoc?.comment === undefined
      ? undefined
      : cleanCommentText(rawJsDocComment(ts, sourceText, jsDoc));
  // `/*****`-style openers leak pure-asterisk lines into the comment text.
  text = text?.replace(/^(?:[ \t]*\*+[ \t]*\n)+/, '').replace(/^[ \t]*\*+[ \t]*$/, '');
  // An explicit `@description` tag wins: the text before it is usually a `property foo` header,
  // not prose.
  const descriptionTag = ts
    .getJSDocTags(node)
    .find((tag) => tag.tagName.text === 'description' && tag.comment !== undefined);
  if (descriptionTag && (tagWins || !text?.trim())) {
    text = cleanCommentText(sourceText.slice(descriptionTag.tagName.end, descriptionTag.end));
  }
  const trimmed = text?.replace(/\s+$/, '');
  if (!trimmed) {
    return {};
  }
  return { description: trimmed, rawdescription: trimmed };
}

function getJsDocTags(ts: DocgenTypeScript, node: tsModule.Node): JsDocTag[] | undefined {
  const tags = ts.getJSDocTags(node);
  if (tags.length === 0) {
    return undefined;
  }
  const sourceText = node.getSourceFile().text;
  return tags.map((tag) => {
    const name = tag.tagName.text;
    const comment = rawTagComment(ts, sourceText, tag);
    // Consumers read `escapedText`; `text` mirrors the raw TypeScript tag-node shape.
    const tagName: { text: string; escapedText: string } = { text: name, escapedText: name };
    return { tagName, ...(comment === undefined ? {} : { comment }) };
  });
}

export function getJsDocTagsField(
  ts: DocgenTypeScript,
  node: tsModule.Node
): { jsdoctags?: JsDocTag[] } {
  const tags = getJsDocTags(ts, node);
  return tags ? { jsdoctags: tags } : {};
}

export function hasJsDocTag(ts: DocgenTypeScript, node: tsModule.Node, tagName: string): boolean {
  return ts.getJSDocTags(node).some((tag) => tag.tagName.text === tagName);
}
