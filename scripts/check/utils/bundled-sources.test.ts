import { describe, expect, it } from 'vitest';

import { getForeignBundledFiles } from './bundled-sources.ts';

describe('getForeignBundledFiles', () => {
  it('lists the files bundled from other packages, relative to the workspace root', () => {
    expect(
      getForeignBundledFiles('/repo', '/repo/code/core', [
        {
          inputs: {
            'src/index.ts': {},
            '../addons/docs/src/blocks/controls/Color.tsx': {},
            '../../node_modules/semver/index.js': {},
            '../../../outside/file.ts': {},
          },
        },
        { inputs: { '../addons/docs/src/blocks/controls/Color.tsx': {} } },
      ])
    ).toEqual(['code/addons/docs/src/blocks/controls/Color.tsx']);
  });

  it('ignores files on another drive than the workspace', () => {
    expect(
      getForeignBundledFiles('C:/repo', 'C:/repo/code/core', [
        { inputs: { 'D:/cache/index.ts': {}, '../addons/a11y/src/constants.ts': {} } },
      ])
    ).toEqual(['code/addons/a11y/src/constants.ts']);
  });

  it('resolves a namespaced import against the file that imports it', () => {
    expect(
      getForeignBundledFiles('/repo', '/repo/code/lib/create-storybook', [
        {
          inputs: {
            '../../addons/vitest/src/updateVitestFile.ts': {
              imports: [
                { path: 'raw:../templates/vitest.config.4.template.ts' },
                { path: 'node:fs', external: true },
              ],
            },
            'raw:../templates/vitest.config.4.template.ts': {},
          },
        },
      ])
    ).toEqual([
      'code/addons/vitest/src/updateVitestFile.ts',
      'code/addons/vitest/templates/vitest.config.4.template.ts',
    ]);
  });
});
