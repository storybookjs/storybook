import { defineConfig, globalIgnores } from 'eslint/config';
import storybook from 'eslint-plugin-storybook';

export default defineConfig([
  globalIgnores(['dist', 'node_modules', '!.storybook']),
  { rules: {} },
  ...storybook.configs['flat/recommended'],
]);
