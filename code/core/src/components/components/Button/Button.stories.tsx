import React from 'react';

import { FaceHappyIcon } from '@storybook/icons';

import { expect, fn, screen, waitFor } from 'storybook/test';
import { styled } from 'storybook/theming/emotion';

import preview from '../../../../../.storybook/preview.tsx';
import { Button } from './Button.tsx';

const meta = preview.meta({
  id: 'button-component',
  title: 'Button',
  component: Button,
  args: { onClick: fn() },
});

const Stack = styled.div({ display: 'flex', flexDirection: 'column', gap: '1rem' });

const Row = styled.div({ display: 'flex', alignItems: 'center', gap: '1rem' });

export const Base = meta.story({
  args: { ariaLabel: false, children: 'Button' },
});

/** This is the variant most commonly used in a toolbar or when a button only contains an icon. */
export const IconButton = meta.story({
  args: {
    ariaLabel: 'Button',
    children: <FaceHappyIcon />,
    padding: 'small',
    variant: 'ghost',
  },
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Button' });

    await userEvent.tab();
    await expect(button).toHaveFocus();
    await expect(await screen.findByRole('tooltip')).toHaveTextContent('Button');
    await expect(button).not.toHaveAccessibleDescription();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
    button.blur();
  },
});

export const Variants = meta.story({
  args: { ariaLabel: false, children: 'Button' },
  render: (args) => (
    <Stack>
      <Row>
        <Button {...args} variant="solid">
          Solid
        </Button>
        <Button {...args} variant="outline">
          Outline
        </Button>
        <Button {...args} variant="ghost">
          Ghost
        </Button>
      </Row>
      <Row>
        <Button {...args} variant="solid" appearance="agentic">
          Agentic
        </Button>
        <Button {...args} variant="outline" appearance="agentic">
          Agentic
        </Button>
        <Button {...args} variant="ghost" appearance="agentic">
          Agentic
        </Button>
      </Row>
    </Stack>
  ),
});

export const PseudoStates = meta.story({
  render: () => (
    <Stack>
      <Row>
        <Button ariaLabel={false} variant="solid">
          Button
        </Button>
        <Button ariaLabel={false} variant="outline">
          Button
        </Button>
        <Button ariaLabel={false} variant="ghost">
          Button
        </Button>
        <Button ariaLabel={false} variant="solid" appearance="agentic">
          Agentic
        </Button>
        <Button ariaLabel={false} variant="outline" appearance="agentic">
          Agentic
        </Button>
        <Button ariaLabel={false} variant="ghost" appearance="agentic">
          Agentic
        </Button>
      </Row>
      <Row id="hover">
        <Button ariaLabel={false} variant="solid">
          Hover
        </Button>
        <Button ariaLabel={false} variant="outline">
          Hover
        </Button>
        <Button ariaLabel={false} variant="ghost">
          Hover
        </Button>
        <Button ariaLabel={false} variant="solid" appearance="agentic">
          Hover
        </Button>
        <Button ariaLabel={false} variant="outline" appearance="agentic">
          Hover
        </Button>
        <Button ariaLabel={false} variant="ghost" appearance="agentic">
          Hover
        </Button>
      </Row>
      <Row id="active">
        <Button ariaLabel={false} variant="solid">
          Active
        </Button>
        <Button ariaLabel={false} variant="outline">
          Active
        </Button>
        <Button ariaLabel={false} variant="ghost">
          Active
        </Button>
        <Button ariaLabel={false} variant="solid" appearance="agentic">
          Active
        </Button>
        <Button ariaLabel={false} variant="outline" appearance="agentic">
          Active
        </Button>
        <Button ariaLabel={false} variant="ghost" appearance="agentic">
          Active
        </Button>
      </Row>
      <Row id="focus">
        <Button ariaLabel={false} variant="solid">
          Focus
        </Button>
        <Button ariaLabel={false} variant="outline">
          Focus
        </Button>
        <Button ariaLabel={false} variant="ghost">
          Focus
        </Button>
        <Button ariaLabel={false} variant="solid" appearance="agentic">
          Focus
        </Button>
        <Button ariaLabel={false} variant="outline" appearance="agentic">
          Focus
        </Button>
        <Button ariaLabel={false} variant="ghost" appearance="agentic">
          Focus
        </Button>
      </Row>
      <Row id="focus-visible">
        <Button ariaLabel={false} variant="solid">
          Focus Visible
        </Button>
        <Button ariaLabel={false} variant="outline">
          Focus Visible
        </Button>
        <Button ariaLabel={false} variant="ghost">
          Focus Visible
        </Button>
      </Row>
      <Row id="focus-visible-agentic">
        <Button ariaLabel={false} variant="solid" appearance="agentic">
          Focus Visible
        </Button>
        <Button ariaLabel={false} variant="outline" appearance="agentic">
          Focus Visible
        </Button>
        <Button ariaLabel={false} variant="ghost" appearance="agentic">
          Focus Visible
        </Button>
      </Row>
    </Stack>
  ),
  parameters: {
    pseudo: {
      hover: '#hover button',
      active: '#active button',
      focus: '#focus button',
      focusVisible: '#focus-visible button, #focus-visible-agentic button',
    },
  },
});

export const WithIcon = meta.story({
  args: {
    ariaLabel: false,
    children: (
      <>
        <FaceHappyIcon />
        Button
      </>
    ),
  },
  render: (args) => (
    <Row>
      <Button variant="solid" {...args} />
      <Button variant="outline" {...args} />
      <Button variant="ghost" {...args} />
    </Row>
  ),
});

export const IconOnly = meta.story({
  args: {
    ariaLabel: 'Button',
    children: <FaceHappyIcon />,
    padding: 'small',
  },
  render: (args) => (
    <Row>
      <Button variant="solid" {...args} />
      <Button variant="outline" {...args} />
      <Button variant="ghost" {...args} />
    </Row>
  ),
});

export const Sizes = meta.story({
  render: () => (
    <Row>
      <Button ariaLabel={false} size="small">
        Small Button
      </Button>
      <Button ariaLabel={false} size="medium">
        Medium Button
      </Button>
    </Row>
  ),
});

export const Paddings = meta.story({
  render: () => (
    <Stack>
      <Row>
        <Button ariaLabel={false} size="small" padding="small">
          Small Padding
        </Button>
        <Button ariaLabel={false} size="small" padding="medium">
          Medium Padding
        </Button>
      </Row>
      <Row>
        <Button ariaLabel={false} size="medium" padding="small">
          Small Padding
        </Button>
        <Button ariaLabel={false} size="medium" padding="medium">
          Medium Padding
        </Button>
      </Row>
    </Stack>
  ),
});

export const Disabled = meta.story({
  args: {
    ariaLabel: false,
    disabled: true,
    children: 'Disabled Button',
    onClick: fn(),
  },
  render: (args) => (
    <Row>
      <Button variant="solid" {...args}>
        Disabled Button
      </Button>
    </Row>
  ),
  play: async ({ args, canvas, step }) => {
    const button = canvas.getByRole('button', { name: 'Disabled Button' });

    await step('Disabled button should be aria-disabled', async () => {
      expect(button).toHaveAttribute('aria-disabled', 'true');
    });

    await step('Disabled button should not be clickable', async () => {
      button.click();
      expect(args.onClick).not.toHaveBeenCalled();
    });

    await step('Disabled button should be focusable for accessibility', async () => {
      const button = canvas.getByRole('button', { name: 'Disabled Button' });
      button.focus();
      expect(button).toHaveFocus();
    });
  },
});

export const ReadOnly = meta.story({
  args: {
    ariaLabel: false,
    readOnly: true,
    children: 'ReadOnly Button',
  },
});

export const WithHref = meta.story({
  render: () => (
    <Row>
      <Button ariaLabel={false} onClick={() => console.log('Hello')}>
        I am a button using onClick
      </Button>
      <Button ariaLabel={false} asChild>
        <a href="https://storybook.js.org/">I am an anchor using Href</a>
      </Button>
    </Row>
  ),
});

export const Animated = meta.story({
  args: {
    ariaLabel: false,
    variant: 'outline',
  },
  render: (args) => (
    <Stack>
      <Row>
        <Button {...args} animation="glow">
          Button
        </Button>
        <Button {...args} animation="jiggle">
          Button
        </Button>
        <Button {...args} animation="rotate360">
          Button
        </Button>
      </Row>
      <Row>
        <Button {...args} animation="glow">
          <FaceHappyIcon /> Button
        </Button>
        <Button {...args} animation="jiggle">
          <FaceHappyIcon /> Button
        </Button>
        <Button {...args} animation="rotate360">
          <FaceHappyIcon /> Button
        </Button>
      </Row>
      <Row>
        <Button {...args} ariaLabel="Happy" animation="glow" padding="small">
          <FaceHappyIcon />
        </Button>
        <Button {...args} ariaLabel="Happy" animation="jiggle" padding="small">
          <FaceHappyIcon />
        </Button>
        <Button {...args} ariaLabel="Happy" animation="rotate360" padding="small">
          <FaceHappyIcon />
        </Button>
      </Row>
    </Stack>
  ),
});

export const AriaLabel = meta.story({
  args: {
    ariaLabel: 'Button',
    children: <FaceHappyIcon />,
  },
});

export const Tooltip = meta.story({
  args: {
    ariaLabel: false,
    children: 'Button',
    tooltip: 'A button can be pressed to perform an action',
  },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Button' });

    await userEvent.keyboard('{Escape}');
    // React Aria requires pointer modality before the trigger's pointerenter event.
    await userEvent.hover(canvasElement);
    await userEvent.hover(button);
    await expect(await screen.findByRole('tooltip')).toHaveTextContent(args.tooltip!);
    await expect(button).toHaveAccessibleName('Button');
    await expect(button).not.toHaveAccessibleDescription();
    await userEvent.unhover(button);
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
  },
});

export const CustomTooltipPlacement = meta.story({
  args: {
    ariaLabel: false,
    children: 'Button',
    tooltip: 'A button can be pressed to perform an action',
    tooltipPlacement: 'bottom-end',
  },
});

export const AriaDescription = meta.story({
  args: {
    ariaLabel: 'Button',
    ariaDescription: 'Clicking this button allegedly makes you happy.',
    children: <FaceHappyIcon />,
  },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Button' });
    await expect(button).toHaveAccessibleDescription(args.ariaDescription!);

    await userEvent.keyboard('{Escape}');
    // React Aria requires pointer modality before the trigger's pointerenter event.
    await userEvent.hover(canvasElement);
    await userEvent.hover(button);
    await expect(await screen.findByRole('tooltip')).toHaveTextContent('Button');
    // The open tooltip neither replaces the description nor adds its text to it.
    await expect(button).toHaveAccessibleDescription(args.ariaDescription!);
    await userEvent.unhover(button);
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
  },
});

export const AriaDescriptionWithoutTooltip = meta.story({
  args: {
    ariaLabel: false,
    ariaDescription: 'Clicking this button allegedly makes you happy.',
    children: 'Button',
  },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Button' })).toHaveAccessibleDescription(
      args.ariaDescription!
    );
  },
});

/** Buttons that share a description text each get their own description element. */
export const SharedAriaDescription = meta.story({
  render: () => (
    <Row>
      <Button ariaLabel="First button" ariaDescription="Shared description">
        <FaceHappyIcon />
      </Button>
      <Button ariaLabel="Second button" ariaDescription="Shared description">
        <FaceHappyIcon />
      </Button>
    </Row>
  ),
  play: async ({ canvas }) => {
    const first = canvas.getByRole('button', { name: 'First button' });
    const second = canvas.getByRole('button', { name: 'Second button' });

    await expect(first).toHaveAccessibleDescription('Shared description');
    await expect(second).toHaveAccessibleDescription('Shared description');
    await expect(first.getAttribute('aria-describedby')).not.toBe(
      second.getAttribute('aria-describedby')
    );
  },
});

export const Shortcut = meta.story({
  args: {
    ariaLabel: false,
    children: 'Button',
    shortcut: ['Control', 'Shift', 'H'],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button')).toHaveAttribute(
      'aria-keyshortcuts',
      'Control+Shift+H'
    );
  },
});

/**
 * When the manager disables keyboard shortcuts, it sets `data-shortcuts-enabled="false"` on the
 * body. Buttons then stop showing and announcing their shortcut.
 */
export const ShortcutWhenShortcutsDisabled = meta.story({
  args: {
    ariaLabel: false,
    children: 'Button',
    tooltip: 'Save',
    shortcut: ['Control', 'Shift', 'H'],
  },
  beforeEach: () => {
    const previous = document.body.getAttribute('data-shortcuts-enabled');
    document.body.setAttribute('data-shortcuts-enabled', 'false');
    return () => {
      if (previous === null) {
        document.body.removeAttribute('data-shortcuts-enabled');
      } else {
        document.body.setAttribute('data-shortcuts-enabled', previous);
      }
    };
  },
  play: async ({ canvas, step, userEvent }) => {
    const button = canvas.getByRole('button');
    await expect(button).not.toHaveAttribute('aria-keyshortcuts');

    await userEvent.tab();
    await expect(button).toHaveFocus();
    await expect(await screen.findByRole('tooltip')).toHaveTextContent(/^Save$/);
    await userEvent.keyboard('{Escape}');

    await step('Shortcut returns when shortcuts are enabled again', async () => {
      document.body.setAttribute('data-shortcuts-enabled', 'true');
      await waitFor(() => expect(button).toHaveAttribute('aria-keyshortcuts', 'Control+Shift+H'));
    });
  },
});

export const ShortcutAndTooltip = meta.story({
  args: {
    ariaLabel: false,
    children: 'Button',
    tooltip: 'A button can be pressed to perform an action',
    shortcut: ['Control', 'Shift', 'H'],
  },
});

export const ShortcutAndDefaultTooltip = meta.story({
  args: {
    ariaLabel: 'Button',
    children: <FaceHappyIcon />,
    shortcut: ['Control', 'Shift', 'H'],
  },
});
