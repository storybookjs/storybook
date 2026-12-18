```js filename=".storybook/manager.js" renderer="common" language="js"
import { addons } from 'storybook/manager-api';

addons.setConfig({
  ui: {
    shortcuts: {
      // Rebind a built-in shortcut
      togglePanel: ['alt', 'P'],
      // Remove the binding of a built-in shortcut
      focusNav: false,
      // Rebind a shortcut that an addon registers, by `${addonId}-${actionName}`
      'storybook/measure-addon-measure': ['alt', 'M'],
    },
  },
});
```

```ts filename=".storybook/manager.ts" renderer="common" language="ts"
import { addons } from 'storybook/manager-api';

addons.setConfig({
  ui: {
    shortcuts: {
      // Rebind a built-in shortcut
      togglePanel: ['alt', 'P'],
      // Remove the binding of a built-in shortcut
      focusNav: false,
      // Rebind a shortcut that an addon registers, by `${addonId}-${actionName}`
      'storybook/measure-addon-measure': ['alt', 'M'],
    },
  },
});
```
