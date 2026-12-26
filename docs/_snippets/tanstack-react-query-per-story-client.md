```ts filename="Navbar.stories.ts" renderer="react" language="ts" tabTitle="CSF 4"
import preview from '../.storybook/preview';
import { queryClientForStory } from '../.storybook/query-clients';

import { Navbar } from './Navbar';

const meta = preview.meta({
  component: Navbar,
});

export const LoggedIn = meta.story({
  beforeEach: ({ id }) => {
    queryClientForStory(id).setQueryData(['currentUser'], {
      id: 'user-1',
      name: 'Ada Lovelace',
    });
  },
});
```

```ts filename="Navbar.stories.ts" renderer="react" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
import type { Meta, StoryObj } from '@storybook/tanstack-react';

import { queryClientForStory } from '../.storybook/query-clients';

import { Navbar } from './Navbar';

const meta = {
  component: Navbar,
} satisfies Meta<typeof Navbar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LoggedIn: Story = {
  beforeEach: ({ id }) => {
    queryClientForStory(id).setQueryData(['currentUser'], {
      id: 'user-1',
      name: 'Ada Lovelace',
    });
  },
};
```
