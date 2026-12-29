```js filename=".storybook/main.mjs" renderer="svelte" language="js"
export default {
  // ...
  framework: {
    name: '@storybook/sveltekit',
    options: {
      // ...
    },
  },
};
```

```ts filename=".storybook/main.ts" renderer="svelte" language="ts"
import type { StorybookConfig } from '@storybook/sveltekit';

const config: StorybookConfig = {
  // ...
  framework: {
    name: '@storybook/sveltekit',
    options: {
      // ...
    },
  },
};

export default config;
```
