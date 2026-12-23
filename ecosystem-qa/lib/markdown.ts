import { capTitle } from './sanitize.ts';

export const fence = (text: string, info = '') => {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const marker = '`'.repeat(Math.max(3, longestRun + 1));
  return [marker + info, text.trim(), marker].join('\n');
};

// A title in a body is one code span, in which GitHub renders no mention, reference, link or markup.
// The fence is one backtick longer than any run in the title, padded when the title starts or ends
// with one, and a blank line would end the span, so whitespace collapses first.
export const inlineTitle = (title: string): string =>
  codeSpan(capTitle(title.replace(/\s+/g, ' ').trim()));

export const codeSpan = (text: string): string => {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const marker = '`'.repeat(longestRun + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${marker}${pad}${text}${pad}${marker}`;
};
