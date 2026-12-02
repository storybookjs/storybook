```jsx filename=".storybook/preview.jsx" renderer="react" language="js" tabTitle="CSF 4"
import * as React from 'react';

// Replace your-framework with the framework you are using (e.g., react-vite, nextjs, nextjs-vite)
import { definePreview } from '@storybook/your-framework';

// 👇 Import a mock component, not a story: stories import this preview file, so importing one here is a circular import
import { NavigationMock } from '../components/NavigationMock';
import GlobalContainerContext from '../components/lib/GlobalContainerContext';

const context = {
  NavigationContainer: NavigationMock,
};

const AppDecorator = (storyFn) => {
  return (
    <GlobalContainerContext.Provider value={context}>{storyFn()}</GlobalContainerContext.Provider>
  );
};

export default definePreview({
  addons: [/* ... */],
  decorators: [AppDecorator],
});
```

```tsx filename=".storybook/preview.tsx" renderer="react" language="ts" tabTitle="CSF 4"
import * as React from 'react';

// Replace your-framework with the framework you are using (e.g., react-vite, nextjs, nextjs-vite)
import { definePreview } from '@storybook/your-framework';

// 👇 Import a mock component, not a story: stories import this preview file, so importing one here is a circular import
import { NavigationMock } from '../components/NavigationMock';
import GlobalContainerContext from '../components/lib/GlobalContainerContext';

const context = {
  NavigationContainer: NavigationMock,
};

const AppDecorator = (storyFn) => {
  return (
    <GlobalContainerContext.Provider value={context}>{storyFn()}</GlobalContainerContext.Provider>
  );
};

export default definePreview({
  addons: [/* ... */],
  decorators: [AppDecorator],
});
```

```jsx filename=".storybook/preview.jsx" renderer="solid" language="js" tabTitle="CSF 4"
import { createJSXDecorator, definePreview } from 'storybook-solidjs-vite';

// 👇 Import a mock component, not a story: stories import this preview file, so importing one here is a circular import
import { NavigationMock } from '../components/NavigationMock';
import GlobalContainerContext from '../components/lib/GlobalContainerContext';

const context = {
  NavigationContainer: NavigationMock,
};

const AppDecorator = createJSXDecorator((storyFn) => {
  return <GlobalContainerContext value={context}>{storyFn()}</GlobalContainerContext>;
});

export default definePreview({
  addons: [/* ... */],
  decorators: [AppDecorator],
});
```

```jsx filename=".storybook/preview.jsx" renderer="solid" language="js" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
import { createJSXDecorator } from 'storybook-solidjs-vite';

import { normal as NavigationNormal } from '../components/Navigation.stories';
import GlobalContainerContext from '../components/lib/GlobalContainerContext';

const context = {
  NavigationContainer: NavigationNormal,
};

const AppDecorator = createJSXDecorator((storyFn) => {
  return <GlobalContainerContext value={context}>{storyFn()}</GlobalContainerContext>;
});
export const decorators = [AppDecorator];
```

```tsx filename=".storybook/preview.tsx" renderer="solid" language="ts" tabTitle="CSF 4"
import { createJSXDecorator, definePreview } from 'storybook-solidjs-vite';

// 👇 Import a mock component, not a story: stories import this preview file, so importing one here is a circular import
import { NavigationMock } from '../components/NavigationMock';
import GlobalContainerContext from '../components/lib/GlobalContainerContext';

const context = {
  NavigationContainer: NavigationMock,
};

const AppDecorator = createJSXDecorator((storyFn) => {
  return <GlobalContainerContext value={context}>{storyFn()}</GlobalContainerContext>;
});

export default definePreview({
  addons: [/* ... */],
  decorators: [AppDecorator],
});
```

```tsx filename=".storybook/preview.tsx" renderer="solid" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
import { createJSXDecorator, type Preview } from 'storybook-solidjs-vite';

import { normal as NavigationNormal } from '../components/Navigation.stories';
import GlobalContainerContext from '../components/lib/GlobalContainerContext';

const context = {
  NavigationContainer: NavigationNormal,
};

const AppDecorator = createJSXDecorator((storyFn) => {
  return <GlobalContainerContext value={context}>{storyFn()}</GlobalContainerContext>;
});

const preview: Preview = {
  decorators: [AppDecorator],
};

export default preview;
```

```tsx filename=".storybook/preview.ts|tsx" renderer="react" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
import * as React from 'react';

// Replace your-framework with the framework you are using, e.g. react-vite, nextjs, nextjs-vite, etc.
import type { Meta, StoryObj } from '@storybook/your-framework';

import { normal as NavigationNormal } from '../components/Navigation.stories';
import GlobalContainerContext from '../components/lib/GlobalContainerContext';

const context = {
  NavigationContainer: NavigationNormal,
};

const AppDecorator = (storyFn) => {
  return (
    <GlobalContainerContext.Provider value={context}>{storyFn()}</GlobalContainerContext.Provider>
  );
};

const preview: Preview = {
  decorators: [AppDecorator],
};

export default preview;
```

```jsx filename=".storybook/preview.js|jsx" renderer="react" language="js" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: https://storybook.js.org/docs/11/writing-stories/csf/upgrade
import * as React from 'react';

import { normal as NavigationNormal } from '../components/Navigation.stories';
import GlobalContainerContext from '../components/lib/GlobalContainerContext';

const context = {
  NavigationContainer: NavigationNormal,
};

const AppDecorator = (storyFn) => {
  return (
    <GlobalContainerContext.Provider value={context}>{storyFn()}</GlobalContainerContext.Provider>
  );
};

export default { decorators: [AppDecorator] };
```
