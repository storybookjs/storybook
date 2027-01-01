import { normalizeStories } from 'storybook/internal/common';
import type { DocsOptions, Options, SecurityConfig, TagsOptions } from 'storybook/internal/types';

import { SB_VIRTUAL_FILES } from './virtual-file-names.ts';

export type PreviewHtml = string | undefined;

export async function transformIframeHtml(html: string, options: Options, base = '/') {
  const { configType, features, presets } = options;
  const build = await presets.apply('build');
  const frameworkOptions = await presets.apply<Record<string, any> | null>('frameworkOptions');
  const headHtmlSnippet = await presets.apply<PreviewHtml>('previewHead');
  const bodyHtmlSnippet = await presets.apply<PreviewHtml>('previewBody');
  const logLevel = await presets.apply('logLevel', undefined);
  const docsOptions = await presets.apply<DocsOptions>('docs');
  const tagsOptions = await presets.apply<TagsOptions>('tags');
  const security = await presets.apply<SecurityConfig | undefined>('security');

  const coreOptions = await presets.apply('core');
  const stories = normalizeStories(await options.presets.apply('stories', [], options), {
    configDir: options.configDir,
    workingDir: process.cwd(),
  }).map((specifier) => ({
    ...specifier,
    importPathMatcher: specifier.importPathMatcher.source,
  }));

  const otherGlobals = {
    ...(build?.test?.disableBlocks ? { __STORYBOOK_BLOCKS_EMPTY_MODULE__: {} } : {}),
    ...(security?.insecureIframeMessaging ? { INSECURE_IFRAME_MESSAGING: true } : {}),
  };

  // Every replacement is a function, so a `$` pattern such as `$&` in the inserted value -- a
  // preview-head snippet, or a string in the framework options -- stays literal.
  const transformedHtml = html
    .replace('[CONFIG_TYPE HERE]', () => configType || '')
    .replace('[LOGLEVEL HERE]', () => logLevel || '')
    .replace(`'[FRAMEWORK_OPTIONS HERE]'`, () => JSON.stringify(frameworkOptions))
    .replace(`('OTHER_GLOBALS HERE');`, () =>
      Object.entries(otherGlobals)
        .map(([k, v]) => `window["${k}"] = ${JSON.stringify(v)};`)
        .join('')
    )
    .replace(`'[CHANNEL_OPTIONS HERE]'`, () =>
      JSON.stringify(coreOptions && coreOptions.channelOptions ? coreOptions.channelOptions : {})
    )
    .replace(`'[FEATURES HERE]'`, () => JSON.stringify(features || {}))
    .replace(`'[STORIES HERE]'`, () => JSON.stringify(stories || {}))
    .replace(`'[DOCS_OPTIONS HERE]'`, () => JSON.stringify(docsOptions || {}))
    .replace(`'[TAGS_OPTIONS HERE]'`, () => JSON.stringify(tagsOptions || {}))
    .replace('<!-- [HEAD HTML SNIPPET HERE] -->', () => headHtmlSnippet || '')
    .replace('<!-- [BODY HTML SNIPPET HERE] -->', () => bodyHtmlSnippet || '');

  if (configType === 'DEVELOPMENT') {
    return transformedHtml.replace(
      'virtual:/@storybook/builder-vite/vite-app.js',
      `${base}@id/__x00__${SB_VIRTUAL_FILES.VIRTUAL_APP_FILE}`
    );
  }

  return transformedHtml;
}
