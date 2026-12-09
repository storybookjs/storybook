// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';

import { keepNavigationOnStoryRoute } from '../routing/navigation.ts';
import { Link, Navigate, createLink, useNavigate } from './react-router.ts';
import { onNavigate } from './spies.ts';

async function renderWithRouter(linkElement: React.ReactNode) {
  const root = createRootRoute();
  const index = createRoute({
    path: '/',
    getParentRoute: () => root,
    component: () => linkElement,
    validateSearch: (search: Record<string, unknown>) => ({
      page: (search.page as number) ?? undefined,
    }),
  });
  const user = createRoute({
    path: '/users/$userId',
    getParentRoute: () => root,
    component: () => null,
  });
  const files = createRoute({
    path: '/files/$',
    getParentRoute: () => root,
    component: () => null,
  });
  const posts = createRoute({
    path: '/posts',
    getParentRoute: () => root,
    validateSearch: (search: Record<string, unknown>) => ({
      tag: (search.tag as string) ?? undefined,
      page: (search.page as number) ?? undefined,
    }),
    component: () => null,
  });
  const about = createRoute({
    path: '/about',
    getParentRoute: () => root,
    component: () => null,
  });
  root.addChildren([index, user, files, posts, about]);
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  keepNavigationOnStoryRoute(router);
  render(<RouterProvider router={router as any} />);
  return router;
}

describe('Link mock', () => {
  beforeEach(() => {
    onNavigate.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('object ref -> rendered anchor', async () => {
    const ref = React.createRef<HTMLAnchorElement>();
    await renderWithRouter(
      <Link to="/about" ref={ref}>
        About
      </Link>
    );

    const link = await screen.findByRole('link');
    expect(link.tagName).toBe('A');
    expect(ref.current).toBe(link);
  });

  it('callback ref -> rendered anchor', async () => {
    const ref = vi.fn<(instance: HTMLAnchorElement | null) => void>();
    await renderWithRouter(
      <Link to="/about" ref={ref}>
        About
      </Link>
    );

    const link = await screen.findByRole('link');
    expect(link.tagName).toBe('A');
    expect(ref).toHaveBeenCalledTimes(1);
    expect(ref).toHaveBeenCalledWith(link);
  });

  it.each([
    {
      name: 'caller onClick -> called once, navigation recorded and blocked',
      onClick: vi.fn(),
      disabled: false,
      navigationEvents: [{ to: '/about', from: '/' }],
    },
    {
      name: 'caller prevents default -> navigation skipped',
      onClick: vi.fn((event: React.MouseEvent<HTMLAnchorElement>) => event.preventDefault()),
      disabled: false,
      navigationEvents: [],
    },
    {
      name: 'disabled link -> navigation skipped',
      onClick: vi.fn(),
      disabled: true,
      navigationEvents: [],
    },
  ])('$name', async ({ onClick, disabled, navigationEvents }) => {
    const router = await renderWithRouter(
      <Link to="/about" onClick={onClick} disabled={disabled} data-testid="click-link">
        About
      </Link>
    );

    const link = await screen.findByTestId('click-link');
    await act(async () => {
      fireEvent.click(link);
    });

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onNavigate.mock.calls).toEqual(navigationEvents.map((event) => [event]));
    expect(router.state.location.href).toBe('/');
  });

  const CustomLink = createLink(
    React.forwardRef<HTMLAnchorElement, React.ComponentProps<'a'>>(function CustomAnchor(
      { children, ...props },
      ref
    ): React.JSX.Element {
      return (
        <a {...props} ref={ref}>
          {children}
        </a>
      );
    })
  );

  function NavigateButton({
    to,
    search,
  }: {
    to: string;
    search?: { page: number };
  }): React.JSX.Element {
    const navigate = useNavigate();
    return <button onClick={() => navigate({ to, search })}>Navigate</button>;
  }

  async function clickNavigation(): Promise<void> {
    const target = await screen.findByText('Navigate');
    await act(async () => {
      fireEvent.click(target);
    });
  }

  it.each([
    {
      name: 'Link to another route -> recorded and location unchanged',
      element: <Link to="/about">Navigate</Link>,
      interact: clickNavigation,
      to: '/about',
      href: '/',
    },
    {
      name: 'Link with new search on the same route -> recorded and location updated',
      element: (
        <Link to="/" search={{ page: 2 }}>
          Navigate
        </Link>
      ),
      interact: clickNavigation,
      to: '/?page=2',
      href: '/?page=2',
    },
    {
      name: 'createLink to another route -> recorded and location unchanged',
      element: <CustomLink to="/about">Navigate</CustomLink>,
      interact: clickNavigation,
      to: '/about',
      href: '/',
    },
    {
      name: 'useNavigate to another route -> recorded and location unchanged',
      element: <NavigateButton to="/about" />,
      interact: clickNavigation,
      to: '/about',
      href: '/',
    },
    {
      name: 'useNavigate with new search on the same route -> recorded and location updated',
      element: <NavigateButton to="/" search={{ page: 2 }} />,
      interact: clickNavigation,
      to: '/?page=2',
      href: '/?page=2',
    },
    {
      name: 'Navigate to another route -> recorded and location unchanged',
      element: (
        <>
          <Navigate to="/about" />
          <span>Story</span>
        </>
      ),
      interact: async () => {
        await screen.findByText('Story');
      },
      to: '/about',
      href: '/',
    },
  ])('$name', async ({ element, interact, to, href }) => {
    const router = await renderWithRouter(element);

    await interact();

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledTimes(1);
      expect(onNavigate).toHaveBeenCalledWith({ to, from: '/' });
      expect(router.state.location.href).toBe(href);
    });
  });

  it('interpolates path params into href and keeps params off the DOM', async () => {
    await renderWithRouter(
      <Link to="/users/$userId" params={{ userId: '42' }} data-testid="user-link">
        Ada
      </Link>
    );

    const link = await screen.findByTestId('user-link');
    expect(link.getAttribute('href')).toBe('/users/42');
    expect(link.hasAttribute('params')).toBe(false);
  });

  it('renders a static route href with no params', async () => {
    await renderWithRouter(
      <Link to="/about" data-testid="about-link">
        About
      </Link>
    );

    const link = await screen.findByTestId('about-link');
    expect(link.getAttribute('href')).toBe('/about');
  });

  it('resolves render-prop children with link state', async () => {
    await renderWithRouter(
      <Link to="/" data-testid="home-link">
        {({ isActive }) => <span>{isActive ? 'active' : 'inactive'}</span>}
      </Link>
    );

    expect(await screen.findByText('active')).toBeTruthy();
  });

  it('serializes search params into the href', async () => {
    await renderWithRouter(
      <Link to="/posts" search={{ tag: 'news', page: 2 }} data-testid="search-link">
        News
      </Link>
    );

    const link = await screen.findByTestId('search-link');
    const href = link.getAttribute('href') ?? '';
    expect(href.startsWith('/posts?')).toBe(true);
    expect(href).toContain('tag=news');
    expect(href).toContain('page=2');
    expect(link.hasAttribute('search')).toBe(false);
  });

  it('interpolates splat params', async () => {
    await renderWithRouter(
      <Link to="/files/$" params={{ _splat: 'reports/q2.pdf' }} data-testid="splat-link">
        Files
      </Link>
    );

    const link = await screen.findByTestId('splat-link');
    expect(link.getAttribute('href')).toBe('/files/reports/q2.pdf');
  });

  it('spies navigation instead of performing it', async () => {
    const router = await renderWithRouter(
      <Link to="/users/$userId" params={{ userId: '42' }} data-testid="user-link">
        Ada
      </Link>
    );

    const link = await screen.findByTestId('user-link');
    await act(async () => {
      fireEvent.click(link);
    });

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledTimes(1);
      expect(onNavigate).toHaveBeenCalledWith({ to: '/users/42', from: '/' });
      expect(router.state.location.pathname).toBe('/');
    });
  });
});
