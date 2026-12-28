/*
This script updates `lib/configs/flat/*.js` files from rule's meta data.
*/
import fs from 'node:fs/promises';
import path from 'node:path';

import { format } from 'oxfmt';
import type { TCategory } from './utils/categories.ts';
import { categories } from './utils/categories.ts';
import {
  MAIN_JS_FILE,
  STORIES_GLOBS,
  extendsCategories,
  formatRules,
  formatSingleRule,
} from './utils/updates.ts';

function formatCategory(category: TCategory) {
  const extendsCategoryId = extendsCategories[category.categoryId];
  if (extendsCategoryId == null) {
    return `
      /*
      * IMPORTANT!
      * This file has been automatically generated,
      * in order to update its content, execute "pnpm exec jiti scripts/update-all.ts" or rebuild this package.
      */
      import type { CompatibleFlatConfig } from '../../types/index.ts';

      import storybookPlugin from '../../index.ts';

      const config: CompatibleFlatConfig[] = [
        {
          name: 'storybook:${category.categoryId}:setup',
          plugins: {
            get storybook() {
              // this getter could just be a direct import, but we need to use a getter to avoid circular references in the types
              return storybookPlugin;
            },
          }
        },
        {
          name: 'storybook:${category.categoryId}:stories-rules',
          files: [${STORIES_GLOBS.join(', ')}],
          rules: ${formatRules(category.rules, ['storybook/no-uninstalled-addons'])}
        },
        {
          name: 'storybook:${category.categoryId}:main-rules',
          files: [${MAIN_JS_FILE.join(', ')}],
          rules: ${formatSingleRule(category.rules, 'storybook/no-uninstalled-addons')}
        }
      ];

      export default config;
    `;
  }
  return `
    /*
    * IMPORTANT!
    * This file has been automatically generated,
    * in order to update its content, execute "pnpm exec jiti scripts/update-all.ts" or rebuild this package.
    */
    import type { CompatibleFlatConfig } from '../../types/index.ts';

    import baseConfig from './${extendsCategoryId}.ts';

    const config: CompatibleFlatConfig[] = [
      ...baseConfig,
      {
        name: 'storybook:${category.categoryId}:rules',
        files: [${STORIES_GLOBS.join(', ')}],
        rules: ${formatRules(category.rules)}
      }
    ];

    export default config;
  `;
}

const FLAT_CONFIG_DIR = path.resolve(import.meta.dirname, '../src/configs/flat');

export async function update() {
  // setup config directory
  await fs.mkdir(FLAT_CONFIG_DIR, { recursive: true }).catch(() => {});

  // Update/add rule files
  await Promise.all(
    categories.map(async (category) => {
      const filePath = path.join(FLAT_CONFIG_DIR, `${category.categoryId}.ts`);
      const { code: content } = await format(
        `${category.categoryId}.ts`,
        formatCategory(category),
        { singleQuote: true }
      );

      await fs.writeFile(filePath, content);
    })
  );
}
