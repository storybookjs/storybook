import { beforeEach, describe, expect, it, vi } from 'vitest';

import { vol } from 'memfs';

import { scaffoldReactNativeCsf4 } from './scaffoldCsf4.ts';

vi.mock('node:fs/promises', { spy: true });

const root = '/project/.rnstorybook';

const csf3Button = `import type { Meta, StoryObj } from '@storybook/react-native';

import { View } from 'react-native';
import { fn } from 'storybook/test';

import { Button } from './Button';

const meta = {
  title: 'Example/Button',
  component: Button,
  decorators: [
    (Story) => (
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        <Story />
      </View>
    ),
  ],
  tags: ['autodocs'],
  args: { onPress: fn() },
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Primary: Story = {
  args: {
    primary: true,
    label: 'Button',
  },
};
`;

const csf3Main = `import type { StorybookConfig } from '@storybook/react-native';

const main: StorybookConfig = {
  stories: ['./stories/**/*.stories.?(ts|tsx|js|jsx)'],
};

export default main;
`;

const csf3Preview = `import type { Preview } from '@storybook/react-native';

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/,
      },
    },
  },
};

export default preview;
`;

const subpathStory = `import preview from '#.storybook/preview';

import { Button } from './Button';

const meta = preview.meta({
  component: Button,
  args: { label: '#.storybook/preview' },
});

export const Primary = meta.story({
  args: { label: 'Button' },
});
`;

describe('scaffoldReactNativeCsf4', () => {
  beforeEach(async () => {
    vol.reset();

    const fsp = await import('node:fs/promises');
    const memfs = await import('memfs');
    vi.mocked(fsp.readdir).mockImplementation(memfs.fs.promises.readdir as typeof fsp.readdir);
    vi.mocked(fsp.readFile).mockImplementation(memfs.fs.promises.readFile as typeof fsp.readFile);
    vi.mocked(fsp.writeFile).mockImplementation(
      memfs.fs.promises.writeFile as typeof fsp.writeFile
    );
  });

  const copiedTemplate = [
    `${root}/main.ts`,
    `${root}/preview.tsx`,
    `${root}/stories/Button.stories.tsx`,
    `${root}/index.ts`,
    `${root}/storybook.requires.ts`,
  ];

  it('does nothing when this run copied no stories or config', async () => {
    await scaffoldReactNativeCsf4('/missing/.rnstorybook', []);

    expect(vol.toJSON()).toEqual({});
  });

  it('rewrites copied CSF 3 config and stories to CSF 4 with a relative preview import', async () => {
    vol.fromNestedJSON({
      [root]: {
        'index.ts': 'export default function StorybookUIRoot() { return null; }\n',
        'storybook.requires.ts': "const annotations = [require('./preview')];\n",
        'main.ts': csf3Main,
        'preview.tsx': csf3Preview,
        stories: {
          'Button.tsx': 'export const Button = () => null;\n',
          'Button.stories.tsx': csf3Button,
        },
      },
    });

    await scaffoldReactNativeCsf4(root, copiedTemplate);

    const files = vol.toJSON() as Record<string, string>;
    const button = files[`${root}/stories/Button.stories.tsx`];
    const main = files[`${root}/main.ts`];
    const preview = files[`${root}/preview.tsx`];

    expect(button).toBe(`import preview from '../preview';

import { View } from 'react-native';
import { fn } from 'storybook/test';

import { Button } from './Button';

const meta = preview.meta({
  title: 'Example/Button',
  component: Button,
  decorators: [
    (Story) => (
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        <Story />
      </View>
    ),
  ],
  tags: ['autodocs'],
  args: { onPress: fn() },
});

export const Primary = meta.story({
  args: {
    primary: true,
    label: 'Button',
  },
});
`);
    expect(main).toBe(`import { defineMain } from '@storybook/react-native/node';

export default defineMain({
  stories: ['./stories/**/*.stories.?(ts|tsx|js|jsx)'],
});
`);
    expect(preview).toBe(`import { definePreview } from '@storybook/react-native';

export default definePreview({
  addons: [],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/,
      },
    },
  },
});
`);

    expect(files[`${root}/index.ts`]).toContain('StorybookUIRoot');
    expect(files[`${root}/storybook.requires.ts`]).toContain("require('./preview')");
    expect(files[`${root}/stories/Button.tsx`]).toContain('export const Button');
  });

  it('replaces a subpath preview import with a relative one', async () => {
    vol.fromNestedJSON({
      [root]: {
        'preview.tsx':
          "import { definePreview } from '@storybook/react-native';\n\nexport default definePreview({});\n",
        stories: {
          'Button.stories.tsx': subpathStory,
        },
      },
    });

    await scaffoldReactNativeCsf4(root, [
      `${root}/preview.tsx`,
      `${root}/stories/Button.stories.tsx`,
    ]);

    const button = (vol.toJSON() as Record<string, string>)[`${root}/stories/Button.stories.tsx`];
    expect(button).toContain("import preview from '../preview'");
    expect(button).toContain("label: '#.storybook/preview'");
    expect(button).not.toContain("from '#.storybook/preview'");
    expect(button).toContain('preview.meta(');
  });

  it('leaves a user story unchanged and converts a copied CSF 3 story that uses Partial<Story["args"]>', async () => {
    const userStory = `import type { Meta } from '@storybook/react-native';

const meta = { title: 'Mine' } satisfies Meta;

export default meta;
export const One = {};
`;
    const copiedStory = `import type { Meta, StoryObj } from '@storybook/react-native';
import { Button } from './Button';

const meta = {
  component: Button,
  decorators: [(Story) => <Story />],
} satisfies Meta<typeof Button>;

export default meta;
type Unused = StoryObj<typeof meta>;
type Story = StoryObj<typeof meta>;
const args: Partial<Story['args']> = { label: 'Save' };
export const Primary: Story = { args };
`;

    vol.fromNestedJSON({
      [root]: {
        'main.ts': csf3Main,
        'preview.tsx': csf3Preview,
        stories: {
          'Button.stories.tsx': copiedStory,
          'Mine.stories.tsx': userStory,
        },
      },
    });

    const copied = [`${root}/main.ts`, `${root}/preview.tsx`, `${root}/stories/Button.stories.tsx`];
    await scaffoldReactNativeCsf4(root, copied);
    const once = (vol.toJSON() as Record<string, string>)[`${root}/stories/Button.stories.tsx`];
    await scaffoldReactNativeCsf4(root, copied);
    const twice = (vol.toJSON() as Record<string, string>)[`${root}/stories/Button.stories.tsx`];

    expect(once).toContain('preview.meta(');
    expect(once).toContain('meta.story(');
    expect(once).not.toContain('type Unused');
    expect(once).not.toContain('Primary: Story');
    expect(once).toContain('type Story = StoryObj<typeof meta>');
    expect(once).toContain("Partial<Story['args']>");
    expect(twice).toBe(once);
    expect((vol.toJSON() as Record<string, string>)[`${root}/stories/Mine.stories.tsx`]).toBe(
      userStory
    );
  });

  it('converts a copied main when the copied files have no preview', async () => {
    vol.fromNestedJSON({
      [root]: {
        'main.ts': csf3Main,
        stories: {
          'Mine.stories.tsx': 'export default { title: "Mine" };\nexport const One = {};\n',
        },
      },
    });

    await scaffoldReactNativeCsf4(root, [`${root}/main.ts`, `${root}/stories/Mine.stories.tsx`]);

    const files = vol.toJSON() as Record<string, string>;
    expect(files[`${root}/main.ts`]).toContain('defineMain');
    expect(files[`${root}/stories/Mine.stories.tsx`]).toBe(
      'export default { title: "Mine" };\nexport const One = {};\n'
    );
  });
});
