```js filename=".storybook/preview.js" renderer="react" language="js" tabTitle="CSF 4"
import { definePreview } from '@storybook/react-vite';

export default definePreview({ addons: [] });
```

```ts filename=".storybook/preview.ts" renderer="react" language="ts" tabTitle="CSF 4"
import { definePreview } from '@storybook/react-vite';

export default definePreview({ addons: [] });
```

```js filename=".storybook/preview.js" renderer="react" language="js" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
export default {};
```

```ts filename=".storybook/preview.ts" renderer="react" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
import type { Preview } from '@storybook/react-vite';

const preview: Preview = {};

export default preview;
```
