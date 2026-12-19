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
  async beforeEach() {
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const ChristmasUI = meta.story({
  async play({ mount }) {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
  },
});
```

```ts filename="Page.stories.ts" renderer="angular" language="ts" tabTitle="CSF 4"
import preview from '../.storybook/preview';

import { Page } from './page.component';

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
  async beforeEach() {
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const ChristmasUI = meta.story({
  async play({ mount }) {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
  },
});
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
  async beforeEach() {
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const ChristmasUI = meta.story({
  async play({ mount }) {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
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
    async beforeEach() {
      return () => {
        globalThis.Date = OriginalDate;
      };
    },
  });
</script>

<Story ({ mount name="ChristmasUI" play="{async"> {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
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
    async beforeEach() {
      return () => {
        globalThis.Date = OriginalDate;
      };
    },
  });
</script>

<Story ({ mount name="ChristmasUI" play="{async"> {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
  }}
/>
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
    async beforeEach() {
      return () => {
        globalThis.Date = OriginalDate;
      };
    },
  });
</script>

<Story ({ mount name="ChristmasUI" play="{async"> {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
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
    async beforeEach() {
      return () => {
        globalThis.Date = OriginalDate;
      };
    },
  });
</script>

<Story ({ mount name="ChristmasUI" play="{async"> {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
  }}
/>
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
  async beforeEach() {
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const ChristmasUI = meta.story({
  async play({ mount }) {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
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
  async beforeEach() {
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
});

export const ChristmasUI = meta.story({
  async play({ mount }) {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
  },
});
```

```ts filename="Page.stories.ts" renderer="common" language="ts" tabTitle="CSF 3"
// ⚠️ CSF versions 1, 2, and 3 will be removed in a future version of Storybook. Upgrade to CSF 4: [https://storybook.js.org/docs/11/writing-stories/csf/upgrade](https://storybook.js.org/docs/11/writing-stories/csf/upgrade)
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

// ...rest of story file

export const ChristmasUI: Story = {
  async beforeEach() {
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
  async play({ mount }) {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
  },
};
```

```js filename="Page.stories.js" renderer="common" language="js" tabTitle="CSF 3"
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

// ...rest of story file

export const ChristmasUI = {
  async beforeEach() {
    return () => {
      globalThis.Date = OriginalDate;
    };
  },
  async play({ mount }) {
    mockDate('2024-12-25T00:00:00.000Z');
    // 👇 Render the component with the mocked date
    await mount();
    // ...rest of test
  },
};
```