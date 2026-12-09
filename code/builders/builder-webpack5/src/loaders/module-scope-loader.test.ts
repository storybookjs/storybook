import { beforeEach, describe, expect, it } from 'vitest';

import { fs, vol } from 'memfs';

import loader from './module-scope-loader.ts';

const resourcePath = '/project/src/Button.stories.tsx';
const map = { version: 3 };

const run = (code: string) =>
  new Promise<string>((done, fail) => {
    const context = {
      async: () => (error: Error | null, result: string, outgoingMap: unknown) =>
        error || outgoingMap !== map
          ? fail(error ?? new Error('The map was not passed on'))
          : done(result),
      fs,
      getOptions: () => ({ workingDir: '/project' }),
      resourcePath,
    } as unknown as ThisParameterType<typeof loader>;
    loader.call(context, code, map as never, undefined);
  });

describe('module scope loader', () => {
  beforeEach(() => {
    vol.reset();
    vol.fromNestedJSON({
      [resourcePath]: `import { Button, type ButtonProps } from './Button';\nexport const Primary: ButtonProps = { component: Button };`,
    });
  });

  it('hands the preview the names its author wrote, under the path the index knows the file by', async () => {
    const code = `import { jsx as _jsx } from 'react/jsx-runtime';\nimport { Button } from './Button';\nexport const Primary = { component: Button };`;

    expect(await run(code)).toBe(
      `${code}\n(globalThis.__STORYBOOK_MODULE_SCOPES__ ||= {})["./src/Button.stories.tsx"] = () => ({ Button, Primary });`
    );
  });

  it('leaves a story file that reached it as CommonJS as it is', async () => {
    const code = `var _Button = require('./Button');\nexports.Primary = { component: _Button.Button };`;

    expect(await run(code)).toBe(code);
  });
});
