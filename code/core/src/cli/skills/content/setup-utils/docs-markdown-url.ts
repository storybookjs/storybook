import { SupportedRenderer } from 'storybook/internal/types';

import type { ProjectInfo } from '../../project-info.ts';

// Agents differ in whether they stop on a certificate error, and a page served past one may be an attacker's.
export const DOCS_CERTIFICATE_RULE =
  'If fetching a docs URL reports a TLS certificate error or warning, stop and report it to the user. Never bypass certificate verification (for example with `curl -k`), and never use content fetched that way.';

/**
 * Builds a markdown-format docs URL with renderer and language query parameters.
 * Appending .md to any Storybook docs URL returns clean markdown with code examples.
 */
export function getDocsMarkdownUrl(
  path: string,
  projectInfo?: Pick<ProjectInfo, 'majorVersion' | 'renderer' | 'language'>
): string {
  const { majorVersion, renderer, language = 'ts' } = projectInfo ?? {};
  const versionSegment = majorVersion ? `/${majorVersion}` : '';
  const params = new URLSearchParams();
  if (renderer) {
    params.set('renderer', renderer === SupportedRenderer.VUE3 ? 'vue' : renderer);
  }
  params.set('language', language);
  const query = params.toString();
  return `https://storybook.js.org/docs${versionSegment}/${path}.md${query ? `?${query}` : ''}`;
}
