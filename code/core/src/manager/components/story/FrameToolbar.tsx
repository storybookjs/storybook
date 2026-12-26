import React, { type FC } from 'react';

import { AbstractToolbar } from 'storybook/internal/components';

import { styled } from 'storybook/theming/emotion';

import { Tool as MeasureTool } from '../../../measure/Tool.tsx';
import { OutlineSelector } from '../../../outline/OutlineSelector.tsx';
import { ToolbarManager } from '../../../toolbar/components/ToolbarManager.tsx';

const Tools = styled(AbstractToolbar)({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 6,
  minHeight: 40,
});

export interface FrameToolbarProps {
  'aria-label'?: string;
}

// The stock tools that only set globals, for the frame of the `PreviewInstanceScope` it is in.
export const FrameToolbar: FC<FrameToolbarProps> = ({
  'aria-label': ariaLabel = 'Frame tools',
}) => (
  <Tools aria-label={ariaLabel}>
    {globalThis.FEATURES?.outline && <OutlineSelector />}
    {globalThis.FEATURES?.measure && <MeasureTool />}
    <ToolbarManager />
  </Tools>
);
