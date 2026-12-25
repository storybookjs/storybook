```ts filename=".storybook/preview.ts" renderer="common" language="ts" tabTitle="TypeScript"
import { definePreview } from '@storybook/your-framework';

// Replace this path with the CSS file exported by your design-token package.
import '@your-design-system/tokens/ios.css';

export default definePreview({
  addons: [/* ... */],
  parameters: {
    backgrounds: {
      options: {
        'ios-light': { name: 'iOS Light', value: '#FFFFFF' },
        'ios-dark': { name: 'iOS Dark', value: '#000000' },
        'ios-grouped': { name: 'iOS Grouped', value: '#F2F2F7' },
      },
    },
    viewport: {
      options: {
        iphone-se: {
          name: 'iPhone SE',
          styles: { width: '375px', height: '667px' },
          type: 'mobile',
        },
        iphone-14: {
          name: 'iPhone 14',
          styles: { width: '390px', height: '844px' },
          type: 'mobile',
        },
        iphone-14-pro-max: {
          name: 'iPhone 14 Pro Max',
          styles: { width: '430px', height: '932px' },
          type: 'mobile',
        },
        ipad: {
          name: 'iPad',
          styles: { width: '768px', height: '1024px' },
          type: 'tablet',
        },
      },
    },
  },
  initialGlobals: {
    backgrounds: { value: 'ios-light' },
    viewport: { value: 'iphone-14' },
  },
});
```

```js filename=".storybook/preview.js" renderer="common" language="js" tabTitle="JavaScript"
import { definePreview } from '@storybook/your-framework';

// Replace this path with the CSS file exported by your design-token package.
import '@your-design-system/tokens/ios.css';

export default definePreview({
  addons: [/* ... */],
  parameters: {
    backgrounds: {
      options: {
        'ios-light': { name: 'iOS Light', value: '#FFFFFF' },
        'ios-dark': { name: 'iOS Dark', value: '#000000' },
        'ios-grouped': { name: 'iOS Grouped', value: '#F2F2F7' },
      },
    },
    viewport: {
      options: {
        iphone-se: {
          name: 'iPhone SE',
          styles: { width: '375px', height: '667px' },
          type: 'mobile',
        },
        iphone-14: {
          name: 'iPhone 14',
          styles: { width: '390px', height: '844px' },
          type: 'mobile',
        },
        iphone-14-pro-max: {
          name: 'iPhone 14 Pro Max',
          styles: { width: '430px', height: '932px' },
          type: 'mobile',
        },
        ipad: {
          name: 'iPad',
          styles: { width: '768px', height: '1024px' },
          type: 'tablet',
        },
      },
    },
  },
  initialGlobals: {
    backgrounds: { value: 'ios-light' },
    viewport: { value: 'iphone-14' },
  },
});
```
