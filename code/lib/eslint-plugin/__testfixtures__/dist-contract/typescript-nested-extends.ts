import { defineConfig } from 'eslint/config';
import storybook from 'eslint-plugin-storybook';

export default defineConfig({
  extends: [storybook.configs['flat/recommended']],
});
