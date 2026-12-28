import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { readStaticIndex } from './static-index.ts';
import { startStaticPreview } from './static-preview.ts';

let root: string;
const stories = { example: { id: 'example', name: 'Example', title: 'Button' } };
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'legacy-index-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
it.each([4, 5])('prefers index.json for version %i', async (v) => {
  await writeFile(join(root, 'index.json'), JSON.stringify({ v, entries: stories }));
  await writeFile(join(root, 'stories.json'), '{}');
  expect(await readStaticIndex(root)).toEqual({ file: 'index.json' });
});
it('serves a v3 stories.json at the manager index URL without changing the build', async () => {
  const index = JSON.stringify({ v: 3, stories });
  await writeFile(join(root, 'stories.json'), index);
  await writeFile(join(root, 'iframe.html'), '<body>legacy</body>');
  const result = await readStaticIndex(root);
  expect(result.file).toBe('stories.json');
  const preview = await startStaticPreview({
    staticDir: root,
    indexFile: result.file,
    features: { experimental_federation: true },
    overrides: {},
  });
  try {
    expect(await (await fetch(preview.origin + '/index.json')).text()).toEqual(index);
    expect(await (await fetch(preview.origin + '/iframe.html?id=example')).text()).toEqual(
      '<body>legacy</body>'
    );
  } finally {
    await preview.close();
  }
});
it.each([
  ['{', 'Invalid JSON'],
  ['{}', 'Missing story index version'],
  ['{"v":2,"stories":{}}', 'Unsupported story index version v2'],
  ['{"v":99,"entries":{}}', 'Unsupported story index version v99'],
  ['{"v":5,"entries":{"bad":null}}', 'Invalid story index entries'],
  ['{"v":3,"entries":{}}', 'Invalid story index entries'],
])('reports incompatible index %s without falling back silently', async (text, message) => {
  await writeFile(join(root, 'index.json'), text);
  await writeFile(join(root, 'stories.json'), JSON.stringify({ v: 3, stories }));
  expect((await readStaticIndex(root)).error).toContain(message);
});
it('reports a missing index', async () => {
  expect((await readStaticIndex(root)).error).toContain('Could not read');
});
