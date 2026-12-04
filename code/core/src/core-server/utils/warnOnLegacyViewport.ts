import type { CsfObject } from 'storybook/internal/csf-tools';
import { once } from 'storybook/internal/node-logger';

export function warnOnLegacyViewport(
  annotations: readonly Pick<CsfObject, 'get' | 'target'>[],
  fileName: string
) {
  const legacy = annotations.find((annotation) =>
    annotation.get(['parameters', 'viewport', 'defaultViewport'])
  );
  if (legacy) {
    const replacement = legacy.target.kind === 'config' ? 'initialGlobals' : 'globals';
    once.warn(
      `The \`parameters.viewport.defaultViewport\` parameter in ${fileName} was removed in Storybook 11 and is ignored. ` +
        `Use \`${replacement}: { viewport: { value: 'mobile1' } }\` instead.\n` +
        'See https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#viewportdefaultviewport-parameter-and-responsiveviewport-removed'
    );
  }
}
