```js filename="Page.stories.js" renderer="react" language="js" tabTitle="CSF 4"
import preview from '../.storybook/preview';

import Page from './Page';

const OriginalDate = globalThis.Date;

function mockDate(isoDate) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate;
}

const meta = preview.meta({
  component: Page,
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const Basic = meta.story({
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
});
```

```ts filename="Page.stories.ts" renderer="angular" language="ts" tabTitle="CSF 4"
import preview from '../.storybook/preview';

import { Page } from './Page.component';

const OriginalDate = globalThis.Date;

function mockDate(isoDate: string) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args: [] | ConstructorParameters<typeof Date>) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static override now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate as DateConstructor;
}

const meta = preview.meta({
  component: Page,
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const Basic = meta.story({
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
});
```

```ts filename="Page.stories.ts" renderer="web-components" language="ts" tabTitle="CSF 4"
import preview from '../.storybook/preview';

const OriginalDate = globalThis.Date;

function mockDate(isoDate: string) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args: [] | ConstructorParameters<typeof Date>) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static override now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate as DateConstructor;
}

const meta = preview.meta({
  component: 'my-page',
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const Basic = meta.story({
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
});
```

```svelte filename="Page.stories.svelte" renderer="svelte" language="js" tabTitle="CSF 4"
<script module>
  import preview from '../.storybook/preview';

  import Page from './Page.svelte';

  const OriginalDate = globalThis.Date;

  function mockDate(isoDate) {
    const fixedTime = new OriginalDate(isoDate).getTime();

    class MockedDate extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          super(fixedTime);
        } else {
          super(...args);
        }
      }

      static now() {
        return fixedTime;
      }
    }

    globalThis.Date = MockedDate;
  }

  const { Story } = preview.meta({
    component: Page,
    // 👇 Set the value of Date for every story in the file
    async beforeEach() {
      mockDate('2024-02-14T00:00:00.000Z');
      // 👇 Restore the original Date after each story finishes
      return () => {
        globalThis.Date = OriginalDate;
      };
    },
  });
</script>

<Story ({ canvas name="Default" play="{async"> {
    // ... This will run with the mocked Date
  }}
/>
```

```svelte filename="Page.stories.svelte" renderer="svelte" language="js" tabTitle="CSF 3"
<!-- ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade) -->
<script module>
  // Replace your-framework with the framework you are using, e.g. sveltekit or svelte-vite
  import { defineMeta } from '@storybook/your-framework';

  import Page from './Page.svelte';

  const OriginalDate = globalThis.Date;

  function mockDate(isoDate) {
    const fixedTime = new OriginalDate(isoDate).getTime();

    class MockedDate extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          super(fixedTime);
        } else {
          super(...args);
        }
      }

      static now() {
        return fixedTime;
      }
    }

    globalThis.Date = MockedDate;
  }

  const { Story } = defineMeta({
    component: Page,
    // 👇 Set the value of Date for every story in the file
    async beforeEach() {
      mockDate('2024-02-14T00:00:00.000Z');
      // 👇 Restore the original Date after each story finishes
      return () => {
        globalThis.Date = OriginalDate;
      };
    },
  });
</script>

<Story ({ canvas name="Default" play="{async"> {
    // ... This will run with the mocked Date
  }}
/>
```

```js filename="Page.stories.js" renderer="web-components" language="js" tabTitle="CSF 4"
import preview from '../.storybook/preview';

const OriginalDate = globalThis.Date;

function mockDate(isoDate) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate;
}

const meta = preview.meta({
  component: 'my-page',
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const Basic = meta.story({
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
});
```

```svelte filename="Page.stories.svelte" renderer="svelte" language="ts" tabTitle="CSF 4"
<script module lang="ts">
  import preview from '../.storybook/preview';

  import Page from './Page.svelte';

  const OriginalDate = globalThis.Date;

  function mockDate(isoDate: string) {
    const fixedTime = new OriginalDate(isoDate).getTime();

    class MockedDate extends OriginalDate {
      constructor(...args: [] | ConstructorParameters<typeof Date>) {
        if (args.length === 0) {
          super(fixedTime);
        } else {
          super(...args);
        }
      }

      static override now() {
        return fixedTime;
      }
    }

    globalThis.Date = MockedDate as DateConstructor;
  }

  const { Story } = preview.meta({
    component: Page,
    // 👇 Set the value of Date for every story in the file
    async beforeEach() {
      mockDate('2024-02-14T00:00:00.000Z');
      // 👇 Restore the original Date after each story finishes
      return () => {
        globalThis.Date = OriginalDate;
      };
    },
  });
</script>

<Story ({ canvas name="Default" play="{async"> {
    // ... This will run with the mocked Date
  }}
/>
```

```svelte filename="Page.stories.svelte" renderer="svelte" language="ts" tabTitle="CSF 3"
<!-- ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade) -->
<script module>
  // Replace your-framework with the framework you are using, e.g. sveltekit or svelte-vite
  import { defineMeta } from '@storybook/your-framework';

  import Page from './Page.svelte';

  const OriginalDate = globalThis.Date;

  function mockDate(isoDate) {
    const fixedTime = new OriginalDate(isoDate).getTime();

    class MockedDate extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          super(fixedTime);
        } else {
          super(...args);
        }
      }

      static now() {
        return fixedTime;
      }
    }

    globalThis.Date = MockedDate;
  }

  const { Story } = defineMeta({
    component: Page,
    // 👇 Set the value of Date for every story in the file
    async beforeEach() {
      mockDate('2024-02-14T00:00:00.000Z');
      // 👇 Restore the original Date after each story finishes
      return () => {
        globalThis.Date = OriginalDate;
      };
    },
  });
</script>

<Story ({ canvas name="Default" play="{async"> {
    // ... This will run with the mocked Date
  }}
/>
```

```ts filename="Page.stories.ts" renderer="react" language="ts" tabTitle="CSF 4"
import preview from '../.storybook/preview';

import { Page } from './Page';

const OriginalDate = globalThis.Date;

function mockDate(isoDate: string) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args: [] | ConstructorParameters<typeof Date>) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static override now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate as DateConstructor;
}

const meta = preview.meta({
  component: Page,
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const Basic = meta.story({
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
});
```

```js filename="Page.stories.js" renderer="react" language="js" tabTitle="CSF 4"
import preview from '../.storybook/preview';

import { Page } from './Page';

const OriginalDate = globalThis.Date;

function mockDate(isoDate) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate;
}

const meta = preview.meta({
  component: Page,
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const Basic = meta.story({
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
});
```

```ts filename="Page.stories.ts" renderer="vue" language="ts" tabTitle="CSF 4"
import preview from '../.storybook/preview';

import Page from './Page.vue';

const OriginalDate = globalThis.Date;

function mockDate(isoDate: string) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args: [] | ConstructorParameters<typeof Date>) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static override now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate as DateConstructor;
}

const meta = preview.meta({
  component: Page,
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const Basic = meta.story({
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
});
```

```js filename="Page.stories.js" renderer="vue" language="js" tabTitle="CSF 4"
import preview from '../.storybook/preview';

import Page from './Page.vue';

const OriginalDate = globalThis.Date;

function mockDate(isoDate) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate;
}

const meta = preview.meta({
  component: Page,
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const Basic = meta.story({
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
});
```

```ts filename="Page.stories.ts" renderer="angular" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade)
import type { Meta, StoryObj } from '@storybook/angular';

import { Page } from './Page.component';

const OriginalDate = globalThis.Date;

function mockDate(isoDate: string) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args: [] | ConstructorParameters<typeof Date>) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static override now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate as DateConstructor;
}

const meta: Meta<Page> = {
  component: Page,
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
};
export default meta;

type Story = StoryObj<Page>;

export const Basic: Story = {
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
};
```

```ts filename="Page.stories.ts" renderer="common" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade)
// Replace your-framework with the framework you are using, e.g. react-vite, nextjs, vue3-vite, etc.
import type { Meta, StoryObj } from '@storybook/your-framework';

import { Page } from './Page';

const OriginalDate = globalThis.Date;

function mockDate(isoDate: string) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args: [] | ConstructorParameters<typeof Date>) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static override now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate as DateConstructor;
}

const meta = {
  component: Page,
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
} satisfies Meta<typeof Page>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Basic: Story = {
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
};
```

```js filename="Page.stories.js" renderer="common" language="js" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade)
import { Page } from './Page';

const OriginalDate = globalThis.Date;

function mockDate(isoDate) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate;
}

export default {
  component: Page,
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
};

export const Basic = {
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
};
```

```ts filename="Page.stories.ts" renderer="web-components" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade)
import type { Meta, StoryObj } from '@storybook/web-components-vite';

const OriginalDate = globalThis.Date;

function mockDate(isoDate: string) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args: [] | ConstructorParameters<typeof Date>) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static override now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate as DateConstructor;
}

const meta: Meta = {
  component: 'my-page',
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
};
export default meta;

type Story = StoryObj;

export const Basic: Story = {
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
};
```

```js filename="Page.stories.js" renderer="web-components" language="js" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade)
const OriginalDate = globalThis.Date;

function mockDate(isoDate) {
  const fixedTime = new OriginalDate(isoDate).getTime();

  class MockedDate extends OriginalDate {
    constructor(...args) {
      if (args.length === 0) {
        super(fixedTime);
      } else {
        super(...args);
      }
    }

    static now() {
      return fixedTime;
    }
  }

  globalThis.Date = MockedDate;
}

export default {
  component: 'my-page',
  // 👇 Set the value of Date for every story in the file
  async beforeEach() {
    mockDate('2024-02-14T00:00:00.000Z');
    // 👇 Restore the original Date after each story finishes
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
};

export const Basic = {
  async play({ canvas }) {
    // ... This will run with the mocked Date
  },
};
```