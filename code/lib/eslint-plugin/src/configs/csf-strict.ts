/*
 * IMPORTANT!
 * This file has been automatically generated,
 * in order to update its content, execute "pnpm exec jiti scripts/update-all.ts" or rebuild this package.
 */
export default {
  extends: 'plugin:storybook/csf',
  overrides: [
    {
      files: ['**/*.stories.@(ts|tsx|js|jsx|mjs|cjs)', '**/*.story.@(ts|tsx|js|jsx|mjs|cjs)'],
      rules: {
        'react-hooks/rules-of-hooks': 'off',
        'import-x/no-anonymous-default-export': 'off',
        'storybook/no-stories-of': 'error',
        'storybook/no-title-property-in-meta': 'error',
      } as const,
    },
  ],
};
