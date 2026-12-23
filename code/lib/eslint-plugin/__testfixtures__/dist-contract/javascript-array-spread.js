import { defineConfig, globalIgnores } from 'eslint/config';
import storybook from 'eslint-plugin-storybook';

export default defineConfig([
  globalIgnores(['dist', 'node_modules', '!.storybook']),
  { rules: {} },
  ...storybook.configs['flat/recommended'],
]);

// @ts-expect-error an unknown config is rejected, so this file is type-checked
void storybook.configs['flat/unknown'];
