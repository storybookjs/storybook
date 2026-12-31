import { isCsfFactoryPreview, readConfig } from 'storybook/internal/csf-tools';
import { logger } from 'storybook/internal/node-logger';
import type { StorybookConfig } from 'storybook/internal/types';

import picocolors from 'picocolors';
import { dedent } from 'ts-dedent';

export async function warnOnIgnoredPreviewAnnotations(
  previewConfigPath: string | undefined,
  { previewAnnotations }: Pick<StorybookConfig, 'previewAnnotations'>
) {
  const isEmpty = Array.isArray(previewAnnotations) && previewAnnotations.length === 0;
  if (!previewConfigPath || !previewAnnotations || isEmpty) {
    return;
  }

  if (!isCsfFactoryPreview(await readConfig(previewConfigPath))) {
    return;
  }

  logger.warn(dedent`
    The ${picocolors.cyan('previewAnnotations')} in your main config are ignored, because your preview config uses ${picocolors.cyan('definePreview')}.

    Import those files in your preview config and add them to the ${picocolors.cyan('addons')} of ${picocolors.cyan('definePreview')} instead:

    import * as annotations from './annotations';

    export default definePreview({
      addons: [annotations],
    });
  `);
}
