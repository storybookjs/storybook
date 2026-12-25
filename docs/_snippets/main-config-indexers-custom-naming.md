```ts filename=".storybook/main.ts" renderer="react" language="ts" tabTitle="CSF 4"
// Replace your-framework with the framework you are using (e.g., react-vite, nextjs, nextjs-vite)
import { defineMain } from '@storybook/your-framework/node';

export default defineMain({
  framework: '@storybook/your-framework',
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)', '../src/**/*.demo.@(js|jsx|mjs|ts|tsx)'],
  experimental_indexers: async (existingIndexers = []) => {
    const csfIndexer = existingIndexers.find((indexer) => indexer.test.test('Widget.stories.tsx'));

    if (!csfIndexer) {
      throw new Error('Could not find a CSF indexer to handle .demo files.');
    }

    return [...existingIndexers, { ...csfIndexer, test: /\.demo\.(m?js|ts)x?$/ }];
  },
});
```

```js filename=".storybook/main.js" renderer="react" language="js" tabTitle="CSF 4"
// Replace your-framework with the framework you are using (e.g., react-vite, nextjs, nextjs-vite)
import { defineMain } from '@storybook/your-framework/node';

export default defineMain({
  framework: '@storybook/your-framework',
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)', '../src/**/*.demo.@(js|jsx|mjs|ts|tsx)'],
  experimental_indexers: async (existingIndexers = []) => {
    const csfIndexer = existingIndexers.find((indexer) => indexer.test.test('Widget.stories.tsx'));

    if (!csfIndexer) {
      throw new Error('Could not find a CSF indexer to handle .demo files.');
    }

    return [...existingIndexers, { ...csfIndexer, test: /\.demo\.(m?js|ts)x?$/ }];
  },
});
```

```ts filename=".storybook/main.ts" renderer="vue" language="ts" tabTitle="CSF 4"
import { defineMain } from '@storybook/vue3-vite/node';

export default defineMain({
  framework: '@storybook/vue3-vite',
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)', '../src/**/*.demo.@(js|jsx|mjs|ts|tsx)'],
  experimental_indexers: async (existingIndexers = []) => {
    const csfIndexer = existingIndexers.find((indexer) => indexer.test.test('Widget.stories.tsx'));

    if (!csfIndexer) {
      throw new Error('Could not find a CSF indexer to handle .demo files.');
    }

    return [...existingIndexers, { ...csfIndexer, test: /\.demo\.(m?js|ts)x?$/ }];
  },
});
```

```js filename=".storybook/main.js" renderer="vue" language="js" tabTitle="CSF 4"
import { defineMain } from '@storybook/vue3-vite/node';

export default defineMain({
  framework: '@storybook/vue3-vite',
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)', '../src/**/*.demo.@(js|jsx|mjs|ts|tsx)'],
  experimental_indexers: async (existingIndexers = []) => {
    const csfIndexer = existingIndexers.find((indexer) => indexer.test.test('Widget.stories.tsx'));

    if (!csfIndexer) {
      throw new Error('Could not find a CSF indexer to handle .demo files.');
    }

    return [...existingIndexers, { ...csfIndexer, test: /\.demo\.(m?js|ts)x?$/ }];
  },
});
```

```ts filename=".storybook/main.ts" renderer="angular" language="ts" tabTitle="CSF 4"
import { defineMain } from '@storybook/angular/node';

export default defineMain({
  framework: '@storybook/angular',
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)', '../src/**/*.demo.@(js|jsx|mjs|ts|tsx)'],
  experimental_indexers: async (existingIndexers = []) => {
    const csfIndexer = existingIndexers.find((indexer) => indexer.test.test('Widget.stories.tsx'));

    if (!csfIndexer) {
      throw new Error('Could not find a CSF indexer to handle .demo files.');
    }

    return [...existingIndexers, { ...csfIndexer, test: /\.demo\.(m?js|ts)x?$/ }];
  },
});
```

```ts filename=".storybook/main.ts" renderer="web-components" language="ts" tabTitle="CSF 4"
import { defineMain } from '@storybook/web-components-vite/node';

export default defineMain({
  framework: '@storybook/web-components-vite',
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)', '../src/**/*.demo.@(js|jsx|mjs|ts|tsx)'],
  experimental_indexers: async (existingIndexers = []) => {
    const csfIndexer = existingIndexers.find((indexer) => indexer.test.test('Widget.stories.tsx'));

    if (!csfIndexer) {
      throw new Error('Could not find a CSF indexer to handle .demo files.');
    }

    return [...existingIndexers, { ...csfIndexer, test: /\.demo\.(m?js|ts)x?$/ }];
  },
});
```

```js filename=".storybook/main.js" renderer="web-components" language="js" tabTitle="CSF 4"
import { defineMain } from '@storybook/web-components-vite/node';

export default defineMain({
  framework: '@storybook/web-components-vite',
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)', '../src/**/*.demo.@(js|jsx|mjs|ts|tsx)'],
  experimental_indexers: async (existingIndexers = []) => {
    const csfIndexer = existingIndexers.find((indexer) => indexer.test.test('Widget.stories.tsx'));

    if (!csfIndexer) {
      throw new Error('Could not find a CSF indexer to handle .demo files.');
    }

    return [...existingIndexers, { ...csfIndexer, test: /\.demo\.(m?js|ts)x?$/ }];
  },
});
```

```js filename=".storybook/main.js" renderer="common" language="js" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
export default {
  // Replace your-framework with the framework you are using, e.g. react-vite, nextjs, vue3-vite, etc.
  framework: '@storybook/your-framework',
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)', '../src/**/*.demo.@(js|jsx|mjs|ts|tsx)'],
  experimental_indexers: async (existingIndexers = []) => {
    const csfIndexer = existingIndexers.find((indexer) => indexer.test.test('Widget.stories.tsx'));

    if (!csfIndexer) {
      throw new Error('Could not find a CSF indexer to handle .demo files.');
    }

    return [...existingIndexers, { ...csfIndexer, test: /\.demo\.(m?js|ts)x?$/ }];
  },
};
```

```ts filename=".storybook/main.ts" renderer="common" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
// Replace your-framework with the framework you are using, e.g. react-vite, nextjs, vue3-vite, etc.
import type { StorybookConfig } from '@storybook/your-framework';

const config: StorybookConfig = {
  framework: '@storybook/your-framework',
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)', '../src/**/*.demo.@(js|jsx|mjs|ts|tsx)'],
  experimental_indexers: async (existingIndexers = []) => {
    const csfIndexer = existingIndexers.find((indexer) => indexer.test.test('Widget.stories.tsx'));

    if (!csfIndexer) {
      throw new Error('Could not find a CSF indexer to handle .demo files.');
    }

    return [...existingIndexers, { ...csfIndexer, test: /\.demo\.(m?js|ts)x?$/ }];
  },
};

export default config;
```
