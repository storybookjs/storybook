import { loadPreviewOrConfigFile } from 'storybook/internal/common';
import { isCsfFactoryPreview, readConfig } from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';
import type { StorybookConfig } from 'storybook/internal/types';

import picocolors from 'picocolors';
import { dedent } from 'ts-dedent';

export async function warnOnIgnoredPreviewAnnotations(
  configDir: string,
  { previewAnnotations }: Pick<StorybookConfig, 'previewAnnotations'>
) {
  const entries = Array.isArray(previewAnnotations) ? previewAnnotations : [];
  if (!previewAnnotations || (Array.isArray(previewAnnotations) && entries.length === 0)) {
    return;
  }

  const previewFile = loadPreviewOrConfigFile({ configDir });
  if (!previewFile || !isCsfFactoryPreview(await readConfig(previewFile))) {
    return;
  }

  const listedEntries = entries.map((entry) => `\n- ${picocolors.cyan(entry)}`).join('');

  logger.warn(dedent`
    The annotations from ${picocolors.cyan('previewAnnotations')} in your main config are not applied, because your preview config uses ${picocolors.cyan('definePreview')}.${listedEntries && `\n${listedEntries}`}

    Import those files in your preview config and add them to the ${picocolors.cyan('addons')} of ${picocolors.cyan('definePreview')} instead. For example:

    import * as annotations from './annotations';

    export default definePreview({
      addons: [annotations],
    });
  `);
}
