import { describe, expect, it } from 'vitest';

import { dedent } from 'ts-dedent';

import { transformImports } from './transform-imports.ts';

const consolidatedPackages = {
  '@storybook/core-common': 'storybook/internal/common',
  '@storybook/theming': 'storybook/theming',
  '@storybook/components': 'storybook/internal/components',
  '@storybook/test': 'storybook/test',
} as const;

describe('transformImports', () => {
  it('renames import declarations', () => {
    expect(
      transformImports(
        dedent`
          import { something } from '@storybook/components';
          import { other } from '@storybook/core-common';
        `,
        consolidatedPackages
      )
    ).toMatchInlineSnapshot(`
      "import { something } from 'storybook/internal/components';
      import { other } from 'storybook/internal/common';"
    `);
  });

  it('does not rename packages that only share a prefix', () => {
    expect(
      transformImports(
        dedent`
          import { a } from '@storybook/test-runner';
          import { b } from '@storybook/test';
        `,
        consolidatedPackages
      )
    ).toMatchInlineSnapshot(`
      "import { a } from '@storybook/test-runner';
      import { b } from 'storybook/test';"
    `);
  });

  it('keeps sub-paths', () => {
    expect(
      transformImports(`import { other } from '@storybook/theming/create';`, consolidatedPackages)
    ).toMatchInlineSnapshot(`"import { other } from 'storybook/theming/create';"`);
  });

  it('renames require calls alongside imports', () => {
    expect(
      transformImports(
        dedent`
          import { something } from '@storybook/components';
          const other = require('@storybook/core-common');
        `,
        consolidatedPackages
      )
    ).toMatchInlineSnapshot(`
      "import { something } from 'storybook/internal/components';
      const other = require('storybook/internal/common');"
    `);
  });

  it('renames a later import on a line that starts with a sub-path import', () => {
    expect(
      transformImports(
        `import { a } from '@storybook/theming/create'; import { b } from '@storybook/theming';`,
        consolidatedPackages
      )
    ).toBe(`import { a } from 'storybook/theming/create'; import { b } from 'storybook/theming';`);
  });

  it('renames both calls when two requires of the same package share a line', () => {
    expect(
      transformImports(
        `const a = require('@storybook/theming/create'), b = require('@storybook/theming/types');`,
        consolidatedPackages
      )
    ).toBe(
      `const a = require('storybook/theming/create'), b = require('storybook/theming/types');`
    );
  });

  it('leaves the rest of a line that follows a sub-path import untouched', () => {
    expect(
      transformImports(
        `import { a } from '@storybook/theming/create'; import { c } from 'react';`,
        consolidatedPackages
      )
    ).toBe(`import { a } from 'storybook/theming/create'; import { c } from 'react';`);
  });

  it('treats a regex character in a package name as a literal', () => {
    expect(
      transformImports(
        dedent`
          import { a } from 'storybookXtest';
          import { b } from 'storybook.test';
        `,
        { 'storybook.test': 'storybook/test' }
      )
    ).toBe(
      dedent`
        import { a } from 'storybookXtest';
        import { b } from 'storybook/test';
      `
    );
  });

  it('returns null when no package matches', () => {
    expect(
      transformImports(
        dedent`
          import { something } from '@storybook/other-package';
          const other = require('some-other-package');
        `,
        consolidatedPackages
      )
    ).toBeNull();
  });
});
