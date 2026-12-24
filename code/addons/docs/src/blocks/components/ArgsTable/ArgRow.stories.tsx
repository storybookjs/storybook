import React from 'react';

import { ResetWrapper } from 'storybook/internal/components';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect, screen, waitFor, within } from 'storybook/test';

import { ArgRow } from './ArgRow';
import { TableWrapper } from './ArgsTable';

export default {
  component: ArgRow,
  title: 'Components/ArgsTable/ArgRow',

  decorators: [
    (getStory) => (
      <ResetWrapper>
        <TableWrapper>
          <tbody>{getStory()}</tbody>
        </TableWrapper>
      </ResetWrapper>
    ),
  ],
  argTypes: {
    updateArgs: { action: 'updateArgs' },
  },
} satisfies Meta<typeof ArgRow>;

export const String = {
  args: {
    row: {
      key: 'someString',
      name: 'Some String',
      description: 'someString description',
      type: {
        required: true,
      },
      control: {
        type: 'text',
      },
      table: {
        type: {
          summary: 'string',
        },
        defaultValue: {
          summary: 'reallylongstringnospaces',
        },
      },
    },
  },
};

export const LongName = {
  args: {
    row: { ...String.args.row, name: 'Really Long String That Takes Up Space' },
  },
};

export const LongDesc = {
  args: {
    row: {
      ...String.args.row,
      description: 'really long description that takes up a lot of space. sometimes this happens.',
    },
  },
};

export const Boolean = {
  args: {
    row: {
      key: 'someBoolean',
      name: 'Some Boolean',
      description: 'someBoolean description',
      type: {
        required: true,
      },
      control: {
        type: 'boolean',
      },
      table: {
        type: {
          summary: 'string',
        },
        defaultValue: {
          summary: 'fixme',
        },
      },
    },
  },
};

export const Color = {
  args: {
    row: {
      key: 'someColor',
      name: 'Some Color',
      type: {
        name: 'string',
      },
      description: 'someColor description',
      table: {
        defaultValue: { summary: '#ff0' },
      },
      control: {
        type: 'color',
      },
    },
  },
};

export const Date = {
  args: {
    row: {
      key: 'someDate',
      name: 'Some Date',
      type: {
        name: 'string',
      },
      description: 'someDate description',
      control: {
        type: 'date',
      },
    },
  },
};

export const Number = {
  args: {
    row: {
      key: 'someNumber',
      name: 'Some Number',
      description: 'someNumber description',
      type: {
        required: false,
      },
      table: {
        type: {
          summary: 'number',
        },
        defaultValue: {
          summary: '0',
        },
      },
      control: {
        type: 'number',
      },
    },
  },
};

export const Range = {
  args: {
    row: {
      ...Number.args.row,
      control: {
        type: 'range',
      },
    },
  },
};

export const Radio = {
  args: {
    row: {
      key: 'someEnum',
      name: 'Some Enum',
      description: 'someEnum description',
      control: {
        type: 'radio',
        argType: { options: ['a', 'b', 'c'] },
      },
    },
  },
};

export const InlineRadio = {
  args: {
    row: { ...Radio.args.row, control: { ...Radio.args.row.control, type: 'inline-radio' } },
  },
};

export const Check = {
  args: {
    row: { ...Radio.args.row, control: { ...Radio.args.row.control, type: 'check' } },
  },
};

export const InlineCheck = {
  args: {
    row: { ...Radio.args.row, control: { ...Radio.args.row.control, type: 'inline-check' } },
  },
};

export const Select = {
  args: {
    row: { ...Radio.args.row, control: { ...Radio.args.row.control, type: 'select' } },
  },
};

export const MultiSelect = {
  args: {
    row: { ...Radio.args.row, control: { ...Radio.args.row.control, type: 'multi-select' } },
  },
};

export const ObjectOf = {
  args: {
    row: {
      key: 'someObject',
      name: 'Some Object',
      description: 'A simple `objectOf` propType.',
      table: {
        type: {
          summary: 'objectOf(number)',
        },
        defaultValue: {
          summary: '{ key: 1 }',
        },
      },
      control: {
        type: 'object',
      },
    },
  },
};

export const ArrayOf = {
  args: {
    row: {
      key: 'someArray',
      name: 'Some Array',
      description: 'array of a certain type',
      table: {
        type: {
          summary: 'number[]',
        },
        defaultValue: {
          summary: '[1, 2, 3]',
        },
      },
      control: {
        type: 'array',
      },
    },
  },
};

export const ComplexObject = {
  args: {
    row: {
      key: 'someComplex',
      name: 'Some Complex',
      description: 'A very complex `objectOf` propType.',
      table: {
        type: {
          summary: 'object',
          detail: `[{
      id: number,
      func: func,
      arr: [{ index: number }]
    }]`,
        },
        defaultValue: {
          summary: 'object',
          detail: `[{
      id: 1,
      func: () => {},
      arr: [{ index: 1 }]
    }]`,
        },
      },
      control: {
        type: 'object',
      },
    },
  },
};

export const Func = {
  args: {
    row: {
      key: 'concat',
      name: 'Concat',
      description: 'concat 2 string values.',
      type: {
        required: true,
      },
      table: {
        type: {
          summary: '(a: string, b: string) => string',
        },
        defaultValue: {
          summary: 'func',
          detail: '(a, b) => { return a + b; }',
        },
        jsDocTags: {
          params: [
            {
              name: 'a',
              description: 'The first string',
            },
            {
              name: 'b',
              description: 'The second string',
            },
          ],
          returns: {
            description: 'The concatenation of both strings',
          },
        },
      },
      control: false,
    },
  },
};

export const LongFunc = {
  args: {
    row: {
      ...Func.args.row,
      table: {
        ...Func.args.row.table,
        defaultValue: {
          summary: 'func',
          detail: `(a, b) => {
  // Calculate various metrics between a and b
  const lengthA = a.length;
  const lengthB = b.length;
  
  // Determine the longer string
  const maxLength = Math.max(lengthA, lengthB);
  const minLength = Math.min(lengthA, lengthB);
  
  // Calculate similarity score
  let matchCount = 0;
  for (let i = 0; i < minLength; i++) {
    if (a[i] === b[i]) {
      matchCount++;
    }
  }
  
  // Compute weighted average
  const similarity = (matchCount / maxLength) * 100;
  
  // Generate result string
  const result = \`Similarity: \${similarity.toFixed(2)}%, Length diff: \${Math.abs(lengthA - lengthB)}\`;
  
  return result;
}`,
        },
      },
    },
  },
  play: async ({ canvas }) => {
    const funcButton = canvas.getByRole('button', { name: 'func' });
    funcButton.click();
    await expect(
      await screen.findByText(/Calculate various metrics between a and b/)
    ).toBeInTheDocument();
  },
} satisfies StoryObj<typeof ArgRow>;

export const LongDetail = {
  args: {
    row: {
      key: 'icon',
      name: 'Icon',
      description: 'The type detail is taller than the viewport.',
      table: {
        type: {
          summary: 'IconName',
          detail: Array.from({ length: 150 }, (_, i) => `'icon${i}'`).join('\n| '),
        },
      },
      control: {
        type: 'text',
      },
    },
  },
  play: async ({ canvas }) => {
    await canvas.getByRole('button', { name: 'IconName' }).click();
    const dialog = await screen.findByRole('dialog');
    const viewport = dialog.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement;
    // The detail renders after the popover opens, so wait for it to overflow.
    await waitFor(() => expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight));
    const { top, bottom } = dialog.getBoundingClientRect();
    await expect(top).toBeGreaterThanOrEqual(0);
    await expect(bottom).toBeLessThanOrEqual(window.innerHeight);
  },
} satisfies StoryObj<typeof ArgRow>;

const enumeration =
  '"search" | "arrow-to-bottom" | "arrow-to-right" | "bell" | "check" | "check-circle"';
export const Enum = {
  args: {
    row: {
      key: 'enum',
      name: 'Some enum',
      type: {
        required: true,
      },
      table: {
        type: {
          summary: enumeration,
        },
      },
    },
  },
};

const longEnumeration =
  '"search" | "arrow-to-bottom" | "arrow-to-right" | "bell" | "check" | "check-circle" | "chevron-up" | "chevron-down" | "chevron-left" | "chevron-right" | "envelope" | "exchange" | "file" | "file-check" | "file-import" | "file-pdf" | "file-times" | "pencil" | "question" | "question-circle" | "sitemap" | "user" | "times" | "plus" | "exclamation-triangle" | "trash-alt" | "long-arrow-up" | "long-arrow-down" | "long-arrow-left" | "long-arrow-right" | "external-link-alt" | "sticky-note" | "chart-line" | "spinner-third"';
export const LongEnum = {
  args: {
    row: {
      key: 'longEnum',
      name: 'Long enum',
      type: {
        required: true,
      },
      table: {
        type: {
          summary: longEnumeration,
        },
      },
    },
  },
  play: async ({ canvas, step }) => {
    await step('Expand long enum', async () => {
      canvas.getByRole('button', { name: 'Show 26 more...' }).click();
      await expect(await canvas.findByText(/exclamation-triangle/)).toBeVisible();
    });
    await step('Collapse long enum', async () => {
      (await canvas.findByRole('button', { name: 'Show less...' })).click();
      expect(await canvas.findByText(/exclamation-triangle/)).not.toBeVisible();
    });
    await step('Re-expand for visual test', async () => {
      (await canvas.findByRole('button', { name: 'Show 26 more...' })).click();
    });
  },
} satisfies StoryObj<typeof ArgRow>;

const complexUnion =
  '((a: string | SVGSVGElement) => void) | RefObject<SVGSVGElement | number> | [a|b] | {a|b} | string | number | boolean | undefined | null';
export const ComplexUnion = {
  args: {
    row: {
      key: 'complexUnion',
      name: 'Complex',
      type: {
        required: true,
      },
      table: {
        type: {
          summary: complexUnion,
        },
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('((a: string | SVGSVGElement) => void)')).toBeVisible();
    await expect(canvas.getByText('RefObject<SVGSVGElement | number>')).toBeVisible();
    await expect(canvas.getByText('[a|b]')).toBeVisible();
    await expect(canvas.getByText('{a|b}')).toBeVisible();
    await expect(canvas.getByText('null')).not.toBeVisible();

    await canvas.getByRole('button', { name: 'Show 1 more...' }).click();
    await expect(canvas.getByText('null')).toBeVisible();

    await (await canvas.findByRole('button', { name: 'Show less...' })).click();
    await waitFor(() => expect(canvas.getByText('null')).not.toBeVisible());
  },
} satisfies StoryObj<typeof ArgRow>;

export const ArrayAndTupleUnion = {
  args: {
    row: {
      name: 'offset',
      table: { type: { summary: 'Array<number> | [number, number]' } },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Array<number>')).toBeVisible();
    await expect(canvas.getByText('[number, number]')).toBeVisible();
  },
} satisfies StoryObj<typeof ArgRow>;

export const Markdown = {
  args: {
    row: {
      key: 'someString',
      name: 'Some String',
      description:
        'A `prop` can *support* __markdown__ syntax. This was ship in ~~5.2~~ 5.3. [Find more info in the storybook docs.](https://storybook.js.org/)',
      table: {
        type: {
          summary: 'string',
        },
      },
      control: {
        type: 'text',
      },
    },
  },
};

export const StringCompact = {
  args: { ...String.args, compact: true },
};

export const StringNoControls = {
  args: {
    row: String.args.row,
  },
};

export const StringNoControlsCompact = {
  args: {
    row: String.args.row,
    compact: true,
  },
};

export const JsDocMarkdown = {
  name: 'JSDoc Markdown reproduction',
  args: {
    row: {
      ...Func.args.row,
      description: 'Regular description: **bold**, *italic* and `code`.',
      table: {
        ...Func.args.row.table,
        jsDocTags: {
          params: [
            {
              name: 'a',
              description: 'Parameter description: **bold**, *italic* and `code`.',
            },
            {
              name: 'b',
              description: 'Another parameter with **important information**.',
            },
          ],
          returns: {
            description: 'Returns **combined text**.',
          },
        },
      },
    },
  },
  play: async ({ canvas }) => {
    const description = within(canvas.getByText(/^Regular description:/));
    await expect(description.getByText('bold', { selector: 'strong' })).toBeVisible();
    await expect(description.getByText('italic', { selector: 'em' })).toBeVisible();
    await expect(description.getByText('code', { selector: 'code' })).toBeVisible();

    const parameter = within(canvas.getByRole('row', { name: /^a Parameter description:/ }));
    await expect(parameter.getByText('bold', { selector: 'strong' })).toBeVisible();
    await expect(parameter.getByText('italic', { selector: 'em' })).toBeVisible();
    await expect(parameter.getByText('code', { selector: 'code' })).toBeVisible();

    const secondParameter = within(canvas.getByRole('row', { name: /^b Another parameter/ }));
    await expect(
      secondParameter.getByText('important information', { selector: 'strong' })
    ).toBeVisible();

    const returns = within(canvas.getByRole('row', { name: /^Returns Returns/ }));
    await expect(returns.getByText('combined text', { selector: 'strong' })).toBeVisible();
  },
} satisfies StoryObj<typeof ArgRow>;

export const JsDocMarkdownParagraphs = {
  args: {
    row: {
      ...Func.args.row,
      table: {
        ...Func.args.row.table,
        jsDocTags: {
          params: [
            {
              name: 'a',
              description:
                'First **paragraph**.\n\nSecond paragraph with a [link](https://storybook.js.org/).',
            },
          ],
          returns: {
            description: 'Returns *combined text* with `code`.',
          },
        },
      },
    },
  },
  play: async ({ canvas }) => {
    const parameter = within(canvas.getByRole('row', { name: /^a First paragraph/ }));
    await expect(parameter.getAllByRole('paragraph')).toHaveLength(2);
    await expect(parameter.getByText('paragraph', { selector: 'strong' })).toBeVisible();
    await expect(parameter.getByRole('link', { name: 'link' })).toHaveAttribute(
      'href',
      'https://storybook.js.org/'
    );

    const returns = within(canvas.getByRole('row', { name: /^Returns Returns/ }));
    await expect(returns.getByText('combined text', { selector: 'em' })).toBeVisible();
    await expect(returns.getByText('code', { selector: 'code' })).toBeVisible();
  },
} satisfies StoryObj<typeof ArgRow>;

export const JsDocEmptyDescriptions = {
  args: {
    row: {
      ...Func.args.row,
      table: {
        ...Func.args.row.table,
        jsDocTags: {
          params: [{ name: 'empty', description: '' }, { name: 'missing' }],
          returns: { description: '' },
        },
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('empty')).not.toBeInTheDocument();
    await expect(canvas.queryByText('missing')).not.toBeInTheDocument();

    const returns = within(canvas.getByRole('row', { name: 'Returns' }));
    await expect(returns.getAllByRole('cell')[1]).toBeEmptyDOMElement();
  },
} satisfies StoryObj<typeof ArgRow>;

export const JsDocMissingReturnDescription = {
  args: {
    row: {
      ...JsDocEmptyDescriptions.args.row,
      table: {
        ...JsDocEmptyDescriptions.args.row.table,
        jsDocTags: {
          ...JsDocEmptyDescriptions.args.row.table.jsDocTags,
          returns: {},
        },
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('empty')).not.toBeInTheDocument();
    await expect(canvas.queryByText('missing')).not.toBeInTheDocument();
    await expect(canvas.queryByText('Returns')).not.toBeInTheDocument();
    await expect(canvas.getAllByRole('table')).toHaveLength(1);
  },
} satisfies StoryObj<typeof ArgRow>;
