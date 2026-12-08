import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { Source, SourceError } from './Source';

const meta = {
  component: Source,
} satisfies Meta<typeof Source>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Loading: Story = {
  args: { isLoading: true },
};

export const JSX: Story = {
  args: {
    code: `
<MyComponent boolProp scalarProp={1} complexProp={{ foo: 1, bar: '2' }}>
  <SomeOtherComponent funcProp={(a) => a.id} />
</MyComponent>
`,
    language: 'jsx',
    format: false,
  },
};

export const CSSWithDarkMode: Story = {
  args: {
    code: `
@-webkit-keyframes blinker {
  from { opacity: 1.0; }
  to { opacity: 0.0; }
}

.waitingForConnection {
  -webkit-animation-name: blinker;
  -webkit-animation-iteration-count: infinite;
  -webkit-animation-timing-function: cubic-bezier(.5, 0, 1, 1);
  -webkit-animation-duration: 1.7s;
}
`,
    language: 'css',
    format: false,
    dark: true,
  },
};

export const GraphQLWithFormatting: Story = {
  args: {
    code: `query HeroNameAndFriends($episode: Episode) {
          hero(episode: $episode) {
            name
            friends {
              name
            }
          }
        }
`,
    language: 'graphql',
  },
};

export const Bash: Story = {
  args: {
    code: `# Add Storybook to a project
npx storybook@latest init --type react
export STORYBOOK_DISABLE_TELEMETRY="$CI"`,
    language: 'bash',
    format: false,
  },
};

export const JSON: Story = {
  args: {
    code: `{
  "name": "my-design-system",
  "private": true,
  "scripts": { "storybook": "storybook dev -p 6006" },
  "workspaces": ["packages/*"],
  "version": 1
}`,
    language: 'json',
    format: false,
  },
};

export const YAML: Story = {
  args: {
    code: `name: Chromatic
on: push
jobs:
  chromatic:
    runs-on: ubuntu-latest # any runner
    steps:
      - uses: actions/checkout@v4`,
    language: 'yml',
    format: false,
  },
};

export const SCSS: Story = {
  args: {
    code: `$brand: #ff4785;

.button {
  color: $brand;
  &:hover { color: darken($brand, 10%); }
}`,
    language: 'scss',
    format: false,
  },
};

export const Markdown: Story = {
  args: {
    code: `# Button

Use \`<Button>\` for **actions**. See [the docs](https://storybook.js.org).

> A link is not a button.`,
    language: 'md',
    format: false,
  },
};

export const NoStory: Story = {
  args: {
    error: SourceError.NO_STORY,
    format: false,
  },
};

export const SourceUnavailable: Story = {
  args: {
    error: SourceError.SOURCE_UNAVAILABLE,
    format: false,
  },
};

export const JSXSmallViewport: Story = {
  args: {
    ...JSX.args,
  },
  parameters: {
    chromatic: { viewports: [320] },
  },
  render: (args) => (
    <div style={{ width: 320 }}>
      <Source {...args} />
    </div>
  ),
};

/**
 * A snippet the provider flagged as an incomplete example. The caveat sits top-right, clear of the
 * copy action bar in the bottom-right corner.
 */
export const IncompleteSnippet: Story = {
  args: {
    code: `import { Component } from '@angular/core';

@Component({
  selector: 'app-demo',
  imports: [LocalComponent],
  template: \`<sb-local-component [heading]="'Declared here'"></sb-local-component>\`,
})
export class DemoComponent {}`,
    language: 'typescript',
    format: false,
    warning:
      'LocalComponent is declared in the story file, so the snippet references it without importing it.',
  },
};
