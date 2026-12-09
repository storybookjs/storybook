import type { ComponentProps } from 'react';
import { useState } from 'react';

import preview from '../../../../.storybook/preview.tsx';
import { Button } from '../../components/index.ts';
import { TextFlip } from './TextFlip.tsx';

const Counter = ({
  text,
  reverse = false,
  ...props
}: { text: string; reverse?: boolean } & ComponentProps<typeof TextFlip>) => {
  const [value, setValue] = useState(Number(text));
  return (
    <Button
      ariaLabel={reverse ? 'Decrease value' : 'Increase value'}
      onClick={() => setValue(reverse ? value - 1 : value + 1)}
    >
      <TextFlip text={String(value)} {...props} />
    </Button>
  );
};

const meta = preview.meta({
  component: TextFlip,
  tags: ['autodocs'],
  args: {
    text: 'Use controls to change this',
    placeholder: 'This is some long placeholder text',
  },
  render: (args) => (
    <Button ariaLabel="Example value">
      <TextFlip {...args} />
    </Button>
  ),
});

export const Default = meta.story({});

export const Increasing = meta.story(() => <Counter placeholder="00" text="-1" />);

export const Decreasing = meta.story(() => <Counter placeholder="00" text="99" reverse />);
