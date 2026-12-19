```js filename=".storybook/preview.js|jsx" renderer="common" language="js" tabTitle="CSF 4"
// Replace your-framework with the framework you are using (e.g., react-vite, vue3-vite, angular, sveltekit, etc.)
import { definePreview } from '@storybook/your-framework';

const OriginalDate = globalThis.Date;

export default definePreview({
  addons: [/* ... */],
  async beforeEach() {
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});
```

```ts filename=".storybook/preview.ts|tsx" renderer="common" language="ts" tabTitle="CSF 4"
// Replace your-framework with the framework you are using (e.g., react-vite, vue3-vite, angular, sveltekit, etc.)
import { definePreview } from '@storybook/your-framework';

const OriginalDate = globalThis.Date;

export default definePreview({
  addons: [/* ... */],
  async beforeEach() {
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});
```

```ts filename=".storybook/preview.ts|tsx" renderer="common" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade)
// Replace your-framework with the framework you are using, e.g. react-vite, nextjs, vue3-vite, etc.
import type { Preview } from '@storybook/your-framework';

const OriginalDate = globalThis.Date;

const preview: Preview = {
  async beforeEach() {
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
};

export default preview;
```

```js filename=".storybook/preview.js|jsx" renderer="common" language="js" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade)
const OriginalDate = globalThis.Date;

export default {
  async beforeEach() {
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
};
```