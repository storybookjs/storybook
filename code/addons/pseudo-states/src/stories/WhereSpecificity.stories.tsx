import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import './where-specificity.css';

const meta = {
  title: 'Where specificity',
  render: () => (
    <>
      <a href="#where" className="where-specificity-link">
        Zero-specificity link
      </a>
      <a href="#ordinary" className="ordinary-specificity-link">
        Ordinary link
      </a>
    </>
  ),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const Cascade: Story = {};
