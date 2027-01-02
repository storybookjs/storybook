```jsx filename="addon-example/src/manager.js" renderer="common" language="js"
import { addons } from 'storybook/manager-api';

addons.register('my-addon', (api) => {
  api.experimental_overrideShortcutAction('search', () => {
    // Open your own search here
  });
});
```

```tsx filename="addon-example/src/manager.tsx" renderer="common" language="ts"
import { addons } from 'storybook/manager-api';

addons.register('my-addon', (api) => {
  api.experimental_overrideShortcutAction('search', () => {
    // Open your own search here
  });
});
```
