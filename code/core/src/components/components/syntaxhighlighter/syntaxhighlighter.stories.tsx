import type { ComponentProps } from 'react';
import React from 'react';

import { expect, waitFor } from 'storybook/test';
import { ThemeProvider, ensure, themes } from 'storybook/theming/emotion';

import { SyntaxHighlighter } from './lazy-syntaxhighlighter.tsx';

export default {
  component: SyntaxHighlighter,
};

export const JS = {
  args: {
    language: 'js',
    children: `import React, { createElement } from 'react';
import { Good, Things } from 'life';

const result = () => createElement(Good, [createElement(Things, [], { all: true }), []);

console.log(result);
export { result as default };`,
  },
};

export const Default = JS;

export const Bash = {
  args: {
    language: 'bash',
    children: `npx npm-check-updates ' / storybook / ' -u && npm install`,
  },
};

export const CSS = {
  args: {
    language: 'css',
    children: `.className {
              border: 1px solid hotpink;
            }`,
  },
};

export const JSON = {
  args: {
    language: 'json',
    children: `{
        "number": 1,
        "string": "something",
        "object": {
          "property": "value",
        },
        array: [1,2,3],
      }`,
  },
};

export const Markdown = {
  args: {
    language: 'markdown',
    children: `
# a big header

some code:
      
\`\`\`js
const name = "a string";
\`\`\`
      
> crazy`,
  },
};

export const Yaml = {
  args: {
    language: 'yaml',
    children: `
      product:
        - sku: BL394D
          quantity: 4
          description: Basketball
          price: 450.00
`,
  },
};

export const JSX = {
  args: {
    language: 'jsx',
    children: `import { Good, Things } from 'life';

    const result = () => <Good><Things all={true} /></Good>;

    export { result as default };
`,
  },
};

export const GraphQL = {
  args: {
    language: 'graphql',
    children: `query HeroNameAndFriends($episode: Episode) {
      hero(episode: $episode) {
        name
      friends {
          name
      }
    }
  }
`,
  },
};

export const CustomSyntax = {
  args: {
    language: 'scss',
    children: `// Custom language syntax registered
div.parent {
  div.child {
    color: $red;
  }
}`,
  },
  loaders: [
    async () => {
      const scss = (await import('react-syntax-highlighter/dist/esm/languages/prism/scss')).default;
      SyntaxHighlighter.registerLanguage('scss', scss);
    },
  ],
};

export const Unsupported = {
  args: {
    language: 'C#',
    children: `// A Hello World! program in C#.
    using System;
    namespace HelloWorld
    {
        class Hello
      {
          static void Main()
        {
            Console.WriteLine("Hello World!");

          // Keep the console window open in debug mode.
          Console.WriteLine("Press any key to exit.");
          Console.ReadKey();
        }
      }
    }`,
  },
};

export const UnsupportedDark = {
  args: {
    language: 'C#',
    children: `// A Hello World! program in C#.
    using System;
    namespace HelloWorld
    {
        class Hello
      {
          static void Main()
        {
            Console.WriteLine("Hello World!");

          // Keep the console window open in debug mode.
          Console.WriteLine("Press any key to exit.");
          Console.ReadKey();
        }
      }
    }`,
  },
  render: (args: ComponentProps<typeof SyntaxHighlighter>) => (
    <ThemeProvider theme={ensure(themes.dark)}>
      <SyntaxHighlighter {...args} />
    </ThemeProvider>
  ),
};

export const Story = {
  args: {
    language: 'jsx',
    children: `import type { Meta, StoryObj } from '@storybook/react-vite';

    import { Header } from './Header';
    
    const meta = {
      title: 'Example/Header',
      component: Header,
      // This component will have an automatically generated Autodocs entry: https://storybook.js.org/docs/writing-docs/autodocs
      tags: ['autodocs'],
      parameters: {
        // More on how to position stories at: https://storybook.js.org/docs/configure/story-layout
        layout: 'fullscreen',
      },
    } satisfies Meta<typeof Header>;
    
    export default meta;
    type Story = StoryObj<typeof meta>;
    
    export const LoggedIn: Story = {
      args: {
        user: {
          name: 'Jane Doe',
        },
      },
    };
    
    export const LoggedOut: Story = {};
    `,
  },
};

export const BorderedCopyable = {
  args: {
    copyable: true,
    bordered: true,
    language: 'jsx',
    children: `import { Good, Things } from 'life';

    const result = () => <Good><Things /></Good>;

    export { result as default };`,
  },
};

export const Padded = {
  args: {
    padded: true,
    language: 'jsx',
    children: `import { Good, Things } from 'life';

    const result = () => <Good><Things /></Good>;

    export { result as default };`,
  },
};

const RED = 'rgb(255, 0, 0)';

const globalProjectStyles = `
  body { text-align: center; }
  body pre { color: ${RED}; border: 4px solid ${RED}; max-width: 50px; }
  div { color: ${RED}; letter-spacing: 9px; }
  span { color: ${RED}; font-weight: 900; }
  .comment { background: ${RED}; }
  .token.operator { background: ${RED}; }
`;

export const DarkWithGlobalStyles = {
  args: {
    language: 'jsx',
    showLineNumbers: true,
    children: `import { Good } from 'life';\nconst result = () => <Good />;`,
  },
  render: (args: ComponentProps<typeof SyntaxHighlighter>) => (
    <ThemeProvider theme={ensure(themes.dark)}>
      <style>{globalProjectStyles}</style>
      <SyntaxHighlighter {...args} />
    </ThemeProvider>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const importedName = await waitFor(() => {
      const token = canvasElement.querySelector('.token.imports');
      expect(token).not.toBeNull();
      return token!;
    });
    const pre = getComputedStyle(importedName.closest('pre')!);
    const code = getComputedStyle(importedName.closest('pre')!.firstElementChild!);
    const token = getComputedStyle(importedName);
    const operator = getComputedStyle(canvasElement.querySelector('.token.operator')!);
    const lineNumber = getComputedStyle(
      canvasElement.querySelector('.react-syntax-highlighter-line-number')!
    );

    await expect(pre.color).not.toBe(RED);
    await expect(pre.borderTopWidth).toBe('0px');
    await expect(pre.maxWidth).toBe('none');
    await expect(pre.textAlign).toBe('start');
    await expect(code.color).not.toBe(RED);
    await expect(code.letterSpacing).toBe('normal');
    await expect(token.color).not.toBe(RED);
    await expect(token.fontWeight).toBe('400');
    await expect(operator.backgroundColor).not.toBe(RED);
    await expect(lineNumber.backgroundColor).not.toBe(RED);
  },
};

export const ShowLineNumbers = {
  args: {
    showLineNumbers: true,
    language: 'jsx',
    children: `import { Good, Things } from 'life';

    const result = () => <Good><Things /></Good>;

    export { result as default };`,
  },
};
