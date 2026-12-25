import { defineConfig } from 'eslint/config';
import storybook from 'eslint-plugin-storybook';

export default defineConfig({
  extends: [storybook.configs['flat/recommended']],
});

// @ts-expect-error an unknown config is rejected, so this file is type-checked
void storybook.configs['flat/unknown'];
