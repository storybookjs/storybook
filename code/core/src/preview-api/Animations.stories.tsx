import type React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect, within } from 'storybook/test';
import { keyframes, styled } from 'storybook/theming/emotion';

const fadeIn = keyframes`
  from {
    opacity: 0;
    scale: 0.5;
  }
  to {
    opacity: 1;
    scale: 1;
  }
`;

const rotate = keyframes`
  0% {
    transform: rotate(0deg);
    color: crimson;
  }
  100% {
    transform: rotate(360deg);
    color: yellow;
  }
`;

const growProgress = keyframes`
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
`;

const Component = styled.div(({ styles }: { styles?: React.CSSProperties }) => ({
  display: 'inline-block',
  ...styles,
}));

const meta = {
  component: Component,
  title: 'Animations',
  args: {
    children: <strong>Content</strong>,
  },
} satisfies Meta<typeof Component>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FadeIn: Story = {
  args: {
    styles: {
      animation: `${fadeIn} 3s linear`,
    },
  },
};

export const Infinite: Story = {
  args: {
    styles: {
      animation: `${rotate} 3s linear infinite alternate`,
    },
  },
};

const Container = styled.div({
  height: '150vh',
  width: '100vw',
  background: 'linear-gradient(to bottom, white, silver)',
  position: 'relative',
  textAlign: 'center',
  padding: '120px 0',
});

const Bar = styled.div({
  position: 'fixed',
  left: 0,
  top: 0,
  width: '100%',
  height: 10,
  background: 'crimson',
  transformOrigin: '0 50%',
  animation: `${growProgress} auto linear`,
  animationTimeline: 'scroll()',
});

export const Scroll: Story = {
  args: {
    children: (
      <Container>
        <Bar />
        <span>A red bar appears as you scroll ↓</span>
      </Container>
    ),
  },
  play: async () => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    window.scroll({ top: 100, behavior: 'smooth' });
    await new Promise((resolve) => setTimeout(resolve, 300));
  },
  parameters: {
    layout: 'fullscreen',
  },
};

const Button = styled.button({
  background: 'crimson',
  color: 'white',
  padding: '10px 20px',
  borderRadius: '5px',
  border: 'none',
  transition: 'background 3s linear',
  '&:focus': {
    background: 'mediumblue',
    outline: 'none',
  },
});

export const Transition: Story = {
  args: {
    children: (
      <div style={{ display: 'flex', gap: '10px' }}>
        <Button>I turn blue</Button>
        <Button>I stay red</Button>
      </div>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [button] = await canvas.findAllByRole('button');
    button.focus();
  },
};

// Animations are only paused in Vitest browser mode; elsewhere afterEach runs while they play.
const isVitestBrowser = () => '__vitest_browser__' in globalThis;

const FadeInBox = styled.div({
  animation: `${fadeIn} 3s linear`,
});

/** Content revealed after the play function must not be checked mid-animation. */
export const AnimationAfterPlay: Story = {
  args: {
    children: <FadeInBox hidden>Loaded</FadeInBox>,
  },
  parameters: {
    chromatic: { disableSnapshot: true },
  },
  afterEach: async ({ canvasElement }) => {
    if (!isVitestBrowser()) {
      return;
    }
    const box = canvasElement.querySelector<HTMLElement>('[hidden]')!;
    box.hidden = false;
    // Let the observer run without allowing a frame to render.
    await Promise.resolve();
    expect(getComputedStyle(box).opacity).toBe('1');
  },
};

const FadingButton = styled.button({
  background: 'mediumblue',
  color: 'white',
  padding: '10px 20px',
  border: 'none',
  transition: 'opacity 150ms linear',
  '&:disabled': {
    opacity: 0.5,
  },
});

/** A button leaving its disabled state after the play function must not be checked mid-transition. */
export const TransitionAfterPlay: Story = {
  args: {
    children: <FadingButton disabled>Save</FadingButton>,
  },
  parameters: {
    chromatic: { disableSnapshot: true },
  },
  afterEach: async ({ canvasElement }) => {
    if (!isVitestBrowser()) {
      return;
    }
    const button = canvasElement.querySelector('button')!;
    button.disabled = false;
    expect(getComputedStyle(button).opacity).toBe('1');
  },
};
