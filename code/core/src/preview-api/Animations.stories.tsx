import type React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect, finishAnimations, within } from 'storybook/test';
import { keyframes, styled } from 'storybook/theming/emotion';

import { isTestEnvironment } from './modules/preview-web/render/animation-utils.ts';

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
    // Animations are only paused in Vitest browser mode; elsewhere an animation started here would still be running.
    if (!isTestEnvironment()) {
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

/** A transition started in `afterEach` (after the play phase) must not be observed mid-transition. */
export const TransitionAfterPlay: Story = {
  args: {
    children: <FadingButton disabled>Save</FadingButton>,
  },
  parameters: {
    chromatic: { disableSnapshot: true },
  },
  afterEach: async ({ canvasElement }) => {
    // Transitions are only made instant in Vitest browser mode; elsewhere a transition started here would still be running.
    if (!isTestEnvironment()) {
      return;
    }
    const button = within(canvasElement).getByRole<HTMLButtonElement>('button');
    button.disabled = false;
    expect(getComputedStyle(button).opacity).toBe('1');
  },
};

export const FinishDuringPlay: Story = {
  parameters: { chromatic: { disableSnapshot: true } },
  play: async ({ canvasElement }) => {
    const host = document.createElement('div');
    const outside = document.createElement('div');
    canvasElement.append(host, outside);
    const inner = document.createElement('div');
    host.attachShadow({ mode: 'open' }).append(inner);
    const popup = document.createElement('div');
    inner.attachShadow({ mode: 'open' }).append(popup);

    const fade = (element: Element) =>
      element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 60000, fill: 'both' });

    try {
      fade(popup);
      const sibling = fade(outside);
      finishAnimations(host);
      const opacity = getComputedStyle(popup).opacity;
      const siblingState = sibling.playState;

      fade(popup);
      finishAnimations();
      const documentOpacity = getComputedStyle(popup).opacity;

      await expect(opacity).toBe('1');
      await expect(siblingState).toBe('running');
      await expect(documentOpacity).toBe('1');
      await expect(sibling.playState).toBe('finished');
    } finally {
      host.remove();
      outside.remove();
    }
  },
};
