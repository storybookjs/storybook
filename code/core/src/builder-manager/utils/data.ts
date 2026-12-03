import { basename } from 'node:path';

import { checkRefs, getUncheckedRefs } from 'storybook/internal/common';
import type { Options } from 'storybook/internal/types';

import { executor, getConfig } from '../index.ts';
import { readTemplate } from './template.ts';

export const getData = async (options: Options) => {
  const favicon = options.presets.apply<string>('favicon').then((p) => basename(p));

  const features = options.presets.apply<Record<string, string | boolean>>('features');
  const logLevel = options.presets.apply<string>('logLevel');
  const title = options.presets.apply<string>('title');
  const docsOptions = options.presets.apply('docs', {});
  const tagsOptions = options.presets.apply('tags', {});
  const template = readTemplate('template.ejs');
  const customHead = options.presets.apply<string>('managerHead');

  // we await these, because crucially if these fail, we want to bail out asap
  const [instance, config, uncheckedRefs] = await Promise.all([
    executor.get(),
    getConfig(options),
    getUncheckedRefs(options),
  ]);

  return {
    // The check is a network round trip, and the dev server starts without waiting for it.
    refs: checkRefs(uncheckedRefs),
    features,
    title,
    docsOptions,
    template,
    customHead,
    instance,
    config,
    logLevel,
    favicon,
    tagsOptions,
  };
};
