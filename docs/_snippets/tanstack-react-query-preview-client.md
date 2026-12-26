```tsx filename=".storybook/preview.tsx" renderer="react" language="tsx" tabTitle="CSF 4"
import { QueryClientProvider } from '@tanstack/react-query';
import { definePreview } from '@storybook/tanstack-react';

import { queryClientForStory } from './query-clients';

export default definePreview({
  addons: [/* ... */],
  parameters: {
    tanstack: {
      router: {
        context: ({ storyContext }) => ({
          queryClient: queryClientForStory(storyContext.id),
        }),
      },
    },
  },
  decorators: [
    (Story, context) => (
      <QueryClientProvider client={queryClientForStory(context.id)}>
        <Story />
      </QueryClientProvider>
    ),
  ],
});
```

```tsx filename=".storybook/preview.tsx" renderer="react" language="tsx" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
import { QueryClientProvider } from '@tanstack/react-query';
import type { Preview } from '@storybook/tanstack-react';

import { queryClientForStory } from './query-clients';

const preview: Preview = {
  parameters: {
    tanstack: {
      router: {
        context: ({ storyContext }) => ({
          queryClient: queryClientForStory(storyContext.id),
        }),
      },
    },
  },
  decorators: [
    (Story, context) => (
      <QueryClientProvider client={queryClientForStory(context.id)}>
        <Story />
      </QueryClientProvider>
    ),
  ],
};

export default preview;
```
