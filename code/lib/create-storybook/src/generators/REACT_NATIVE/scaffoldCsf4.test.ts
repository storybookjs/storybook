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

  it('does nothing when the on-device config directory is missing', async () => {
    await scaffoldReactNativeCsf4('/missing/.rnstorybook');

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

    await scaffoldReactNativeCsf4(root);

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

    await scaffoldReactNativeCsf4(root);

    const button = (vol.toJSON() as Record<string, string>)[`${root}/stories/Button.stories.tsx`];
    expect(button).toContain("import preview from '../preview'");
    expect(button).not.toContain('#.storybook/preview');
    expect(button).toContain('preview.meta(');
  });

  it('keeps Partial<Story["args"]> in a story visited again', async () => {
    const source = `import preview from '#.storybook/preview';
import type { StoryObj } from '@storybook/react';

const meta = preview.meta({
  decorators: [(Story) => <Story />],
});

type Story = StoryObj<typeof meta>;
const args: Partial<Story['args']> = {};

export const Primary = meta.story({ args });
`;

    vol.fromNestedJSON({
      [root]: {
        'preview.tsx':
          "import { definePreview } from '@storybook/react-native';\n\nexport default definePreview({});\n",
        stories: {
          'Button.stories.tsx': source,
        },
      },
    });

    await scaffoldReactNativeCsf4(root);

    const button = (vol.toJSON() as Record<string, string>)[`${root}/stories/Button.stories.tsx`];
    expect(button).toContain("import preview from '../preview'");
    expect(button).toContain('type Story = StoryObj<typeof meta>');
    expect(button).toContain("Partial<Story['args']>");
  });
});
