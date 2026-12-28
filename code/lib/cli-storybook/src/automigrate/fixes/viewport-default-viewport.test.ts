import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { beforeEach, expect, it, vi } from 'vitest';

import { formatExistingFile, JsPackageManager } from 'storybook/internal/common';

import { fs, vol } from 'memfs';

import { runFix } from '../helpers/fix-test-utils.ts';
import { globaltypesDefaultValue } from './globaltypes-default-value.ts';
import { allFixes } from './index.ts';
import { viewportDefaultViewport } from './viewport-default-viewport.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/common', { spy: true });

const paths = {
  preview: resolve('.storybook/preview.ts'),
  story: resolve('src/Button.stories.ts'),
};
const options = {
  packageManager: vi.mocked(JsPackageManager.prototype),
  mainConfig: { stories: [] },
  mainConfigPath: resolve('.storybook/main.ts'),
  configDir: resolve('.storybook'),
  storybookVersion: '11.0.0',
  previewConfigPath: paths.preview,
  storiesPaths: [paths.story],
  result: {},
};

beforeEach(() => {
  vi.mocked(readFile).mockImplementation(fs.promises.readFile as typeof readFile);
  vi.mocked(writeFile).mockImplementation(fs.promises.writeFile as typeof writeFile);
  vi.mocked(formatExistingFile).mockImplementation(async (_path, source) => source);
});

const legacy = "parameters: { viewport: { defaultViewport: 'mobile1' } }";
const current = "globals: { viewport: { value: 'mobile1' } }";

// Each row is a file before and after the fix. `null` is a file it leaves as it is and reports.
it.each<[string, keyof typeof paths, string, string | null]>([
  [
    'moves it to initialGlobals in the preview and keeps the other viewport parameters',
    'preview',
    "export default { parameters: { viewport: { defaultViewport: 'mobile1', options: {} } } };",
    "export default { parameters: { viewport: { options: {} } }, initialGlobals: { viewport: { value: 'mobile1' } } };",
  ],
  [
    'moves it to globals in a meta, a story and a story annotated by assignment, and leaves an arg of that name',
    'story',
    `export default { args: { defaultViewport: 1 }, ${legacy} };\nexport const A = { ${legacy} };\nexport const B = () => 'B';\nB.parameters = { viewport: { defaultViewport: 'mobile1' } };`,
    `export default { args: { defaultViewport: 1 }, ${current} };\nexport const A = { ${current} };\nexport const B = () => 'B';\nB.globals = { viewport: { value: 'mobile1' } };`,
  ],
  [
    'moves it to globals in CSF factories',
    'story',
    `import preview from './preview';\nconst meta = preview.meta({ ${legacy} });\nexport const A = meta.story({ ${legacy} });`,
    `import preview from './preview';\nconst meta = preview.meta({ ${current} });\nexport const A = meta.story({ ${current} });`,
  ],
  [
    'moves a value that is not a literal into a viewport global without a value',
    'story',
    'export default { parameters: { viewport: { defaultViewport: sizes.small } }, globals: { viewport: { isRotated: true } } };',
    'export default { globals: { viewport: { isRotated: true, value: sizes.small } } };',
  ],
  [
    'removes it next to a viewport global with a value, which keeps winning',
    'story',
    `export default { ${legacy}, globals: { viewport: { value: 'tablet' } } };`,
    "export default { globals: { viewport: { value: 'tablet' } } };",
  ],
  [
    'reports stories that share one parameters object',
    'story',
    `const shared = { viewport: { defaultViewport: 'mobile1' } };\nexport default {};\nexport const A = { parameters: shared };\nexport const B = { parameters: shared };`,
    null,
  ],
])('%s', async (_name, kind, before, after) => {
  vol.fromJSON({ [paths.preview]: '', [paths.story]: '', [paths[kind]]: before });

  const failures = await runFix(viewportDefaultViewport, options);

  expect(fs.readFileSync(paths[kind], 'utf8')).toBe(after ?? before);
  expect(failures).toEqual(
    after === null ? [{ file: paths[kind], kind, message: expect.any(String) }] : []
  );
});

it('runs after globaltypes-default-value, so a viewport default that fix moves to initialGlobals wins', () => {
  expect(allFixes.indexOf(globaltypesDefaultValue)).toBeLessThan(
    allFixes.indexOf(viewportDefaultViewport)
  );
});
