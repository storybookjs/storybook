// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import React from 'react';

import type { WhatsNewData } from 'storybook/internal/core-events';

import Sidebar from './Sidebar.tsx';

const mocks = vi.hoisted(() => ({
  whatsNewData: undefined as WhatsNewData | undefined,
}));

vi.mock('storybook/manager-api', () => ({
  Consumer: ({
    filter,
    children,
  }: {
    filter: (combo: { state: unknown; api: unknown }) => unknown;
    children: (props: unknown) => React.ReactNode;
  }) =>
    children(
      filter({
        state: {
          ui: {},
          layout: {},
          whatsNewData: mocks.whatsNewData,
        },
        api: {
          isWhatsNewUnread: () =>
            mocks.whatsNewData?.status === 'SUCCESS' && !mocks.whatsNewData.postIsRead,
          getIsPanelShown: () => false,
          getIsNavShown: () => true,
        },
      })
    ),
  experimental_useStatusStore: () => ({}),
}));
vi.mock('../components/sidebar/Sidebar.tsx', () => ({
  Sidebar: ({ menuHighlighted }: { menuHighlighted: boolean }) =>
    React.createElement('button', { 'data-highlighted': String(menuHighlighted) }, 'Menu'),
}));
vi.mock('./Menu.tsx', () => ({ useMenu: () => [] }));

const success = (
  data: Partial<Extract<WhatsNewData, { status: 'SUCCESS' }>> = {}
): WhatsNewData => ({
  status: 'SUCCESS',
  title: 'Test title',
  url: 'https://example.com',
  publishedAt: '2024-01-01',
  excerpt: 'Test excerpt',
  postIsRead: false,
  showNotification: true,
  disableWhatsNewNotifications: false,
  ...data,
});

afterEach(cleanup);

describe('Sidebar menu highlighting', () => {
  it.each([
    [success(), 'true'],
    [success({ disableWhatsNewNotifications: true }), 'false'],
    [success({ postIsRead: true }), 'false'],
    [{ status: 'ERROR' } satisfies WhatsNewData, 'false'],
    [undefined, 'false'],
  ] as const)('maps Whats New data %j to highlighted=%s', (data, highlighted) => {
    mocks.whatsNewData = data;
    render(React.createElement(Sidebar));
    expect(screen.getByRole('button', { name: 'Menu' }).getAttribute('data-highlighted')).toBe(
      highlighted
    );
  });
});
