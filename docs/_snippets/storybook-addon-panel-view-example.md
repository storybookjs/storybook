```jsx filename="addon-example/src/manager.js" renderer="common" language="js"
import React from 'react';

import { addons, types } from 'storybook/manager-api';

const ADDON_ID = 'my-addon';
const VIEW_ID = `${ADDON_ID}/view`;

const PanelList = ({ panels, tools }) => (
  <div style={{ height: '100%', overflow: 'auto' }}>
    {tools}
    {Object.entries(panels).map(([id, { render: Panel }]) => (
      <section key={id}>
        <Panel active />
      </section>
    ))}
  </div>
);

addons.register(ADDON_ID, () => {
  addons.add(VIEW_ID, {
    type: types.experimental_PANEL_VIEW,
    render: PanelList,
  });
});
```

```tsx filename="addon-example/src/manager.tsx" renderer="common" language="ts"
import React from 'react';

import type { Addon_PanelViewProps } from 'storybook/internal/types';

import { addons, types } from 'storybook/manager-api';

const ADDON_ID = 'my-addon';
const VIEW_ID = `${ADDON_ID}/view`;

const PanelList = ({ panels, tools }: Addon_PanelViewProps) => (
  <div style={{ height: '100%', overflow: 'auto' }}>
    {tools}
    {Object.entries(panels).map(([id, { render: Panel }]) => (
      <section key={id}>
        <Panel active />
      </section>
    ))}
  </div>
);

addons.register(ADDON_ID, () => {
  addons.add(VIEW_ID, {
    type: types.experimental_PANEL_VIEW,
    render: PanelList,
  });
});
```
