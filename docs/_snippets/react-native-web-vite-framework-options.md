```js filename=".storybook/main.mjs" renderer="react" language="js" tabTitle="CSF 4"
import { defineMain } from '@storybook/react-native-web-vite/node';

export default defineMain({
  framework: {
    name: '@storybook/react-native-web-vite',
    options: {
      // Add libraries that are not transpiled for web by default
      modulesToTranspile: ['my-library'],
      // Apply Babel plugins/presets (e.g. reanimated) or JSX options (e.g. nativewind)
      pluginReactOptions: {
        jsxRuntime: 'automatic', // 'automatic' | 'classic'
        jsxImportSource: 'react',
        babel: {
          plugins: [],
          presets: [],
        },
      },
    },
  },
});
```

```ts filename=".storybook/main.ts" renderer="react" language="ts" tabTitle="CSF 4"
import { defineMain } from '@storybook/react-native-web-vite/node';

export default defineMain({
  framework: {
    name: '@storybook/react-native-web-vite',
    options: {
      // Add libraries that are not transpiled for web by default
      modulesToTranspile: ['my-library'],
      // Apply Babel plugins/presets (e.g. reanimated) or JSX options (e.g. nativewind)
      pluginReactOptions: {
        jsxRuntime: 'automatic', // 'automatic' | 'classic'
        jsxImportSource: 'react',
        babel: {
          plugins: [],
          presets: [],
        },
      },
    },
  },
});
```

```ts filename=".storybook/main.ts" renderer="react" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
import type { StorybookConfig } from '@storybook/react-native-web-vite';

const config: StorybookConfig = {
  framework: {
    name: '@storybook/react-native-web-vite',
    options: {
      // Add libraries that are not transpiled for web by default
      modulesToTranspile: ['my-library'],
      // Apply Babel plugins/presets (e.g. reanimated) or JSX options (e.g. nativewind)
      pluginReactOptions: {
        jsxRuntime: 'automatic', // 'automatic' | 'classic'
        jsxImportSource: 'react',
        babel: {
          plugins: [],
          presets: [],
        },
      },
    },
  },
};

export default config;
```

```js filename=".storybook/main.mjs" renderer="react" language="js" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
export default {
  framework: {
    name: '@storybook/react-native-web-vite',
    options: {
      // Add libraries that are not transpiled for web by default
      modulesToTranspile: ['my-library'],
      // Apply Babel plugins/presets (e.g. reanimated) or JSX options (e.g. nativewind)
      pluginReactOptions: {
        jsxRuntime: 'automatic', // 'automatic' | 'classic'
        jsxImportSource: 'react',
        babel: {
          plugins: [],
          presets: [],
        },
      },
    },
  },
};
```
