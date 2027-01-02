```jsx filename="addon-example/src/manager.js" renderer="common" language="js"
import React, { useEffect, useState } from 'react';

import { Modal } from 'storybook/internal/components';

import { addons, types, useStorybookApi } from 'storybook/manager-api';

const ADDON_ID = 'my-addon';
const OVERLAY_ID = `${ADDON_ID}/overlay`;

const MyOverlay = () => {
  const api = useStorybookApi();
  const [isOpen, setOpen] = useState(false);

  useEffect(() => {
    api.setAddonShortcut(ADDON_ID, {
      label: 'Open my overlay',
      defaultShortcut: ['O'],
      actionName: 'open',
      action: () => setOpen(true),
    });
  }, [api]);

  return (
    <Modal ariaLabel="My overlay" open={isOpen} onOpenChange={setOpen}>
      Hello from my addon
    </Modal>
  );
};

addons.register(ADDON_ID, () => {
  addons.add(OVERLAY_ID, {
    type: types.experimental_OVERLAY,
    render: MyOverlay,
  });
});
```

```tsx filename="addon-example/src/manager.tsx" renderer="common" language="ts"
import React, { useEffect, useState } from 'react';

import { Modal } from 'storybook/internal/components';

import { addons, types, useStorybookApi } from 'storybook/manager-api';

const ADDON_ID = 'my-addon';
const OVERLAY_ID = `${ADDON_ID}/overlay`;

const MyOverlay = () => {
  const api = useStorybookApi();
  const [isOpen, setOpen] = useState(false);

  useEffect(() => {
    api.setAddonShortcut(ADDON_ID, {
      label: 'Open my overlay',
      defaultShortcut: ['O'],
      actionName: 'open',
      action: () => setOpen(true),
    });
  }, [api]);

  return (
    <Modal ariaLabel="My overlay" open={isOpen} onOpenChange={setOpen}>
      Hello from my addon
    </Modal>
  );
};

addons.register(ADDON_ID, () => {
  addons.add(OVERLAY_ID, {
    type: types.experimental_OVERLAY,
    render: MyOverlay,
  });
});
```
