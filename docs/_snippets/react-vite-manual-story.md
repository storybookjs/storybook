```jsx filename="src/Button.stories.jsx" renderer="react" language="js" tabTitle="CSF 4"
import preview from '../.storybook/preview';

function Button({ label }) {
  return <button>{label}</button>;
}

const meta = preview.meta({
  title: 'Example/Button',
  component: Button,
});

export const Primary = meta.story({
  args: { label: 'Click me' },
});
```

```tsx filename="src/Button.stories.tsx" renderer="react" language="ts" tabTitle="CSF 4"
import preview from '../.storybook/preview';

function Button({ label }: { label: string }) {
  return <button>{label}</button>;
}

const meta = preview.meta({
  title: 'Example/Button',
  component: Button,
});

export const Primary = meta.story({
  args: { label: 'Click me' },
});
```

```jsx filename="src/Button.stories.jsx" renderer="react" language="js" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
function Button({ label }) {
  return <button>{label}</button>;
}

export default {
  title: 'Example/Button',
  component: Button,
};

export const Primary = {
  args: { label: 'Click me' },
};
```

```tsx filename="src/Button.stories.tsx" renderer="react" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
import type { Meta, StoryObj } from '@storybook/react-vite';

function Button({ label }: { label: string }) {
  return <button>{label}</button>;
}

const meta = {
  title: 'Example/Button',
  component: Button,
} satisfies Meta<typeof Button>;

export default meta;

export const Primary: StoryObj<typeof meta> = {
  args: { label: 'Click me' },
};
```
