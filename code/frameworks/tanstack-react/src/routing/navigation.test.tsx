// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRootRoute, createRoute, redirect, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { Link, useNavigate } from '../export-mocks/react-router.ts';
import { onNavigate } from '../export-mocks/spies.ts';
import { createStoryRouter } from './decorator.tsx';

function fakeContext(
  route: unknown,
  extraRouterParams: Record<string, unknown> = {}
): Parameters<typeof createStoryRouter>[0]['context'] {
  return {
    id: 'test--navigation',
    route: undefined,
    parameters: { tanstack: { router: { route, ...extraRouterParams } } },
  } as any;
}

describe('story router navigation', () => {
  beforeEach(() => {
    onNavigate.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it.each([
    {
      name: 'Link to /about -> recorded, /posts and story content retained',
      link: 'About',
      to: '/about',
      href: '/posts',
    },
    {
      name: 'Link to /posts?page=2 -> recorded and search updated',
      link: 'Page 2',
      to: '/posts?page=2',
      href: '/posts?page=2',
    },
  ])('$name', async ({ link, to, href }) => {
    const root = createRootRoute();
    const posts = createRoute({
      path: '/posts',
      getParentRoute: () => root,
      validateSearch: (search: Record<string, unknown>) => ({
        page: (search.page as number) ?? undefined,
      }),
    });
    const about = createRoute({ path: '/about', getParentRoute: () => root });
    root.addChildren([posts, about]);

    const router = createStoryRouter({
      Story: () => (
        <>
          <p>Posts story</p>
          <Link to="/about">About</Link>
          <Link to="/posts" search={{ page: 2 }}>
            Page 2
          </Link>
        </>
      ),
      context: fakeContext(posts, { path: '/posts' }),
    });
    await router.load();
    render(<RouterProvider router={router as any} />);

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: link }));
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/posts');
      expect(router.state.location.href).toBe(href);
      expect(screen.getByText('Posts story').isConnected).toBe(true);
      expect(onNavigate).toHaveBeenCalledTimes(1);
      expect(onNavigate).toHaveBeenCalledWith({ to, from: '/posts' });
    });
  });

  it('useNavigate from /users/1 to /users/2 -> recorded and params updated', async () => {
    const root = createRootRoute();
    const user = createRoute({ path: '/users/$userId', getParentRoute: () => root });
    root.addChildren([user]);

    function Story(): React.JSX.Element {
      const navigate = useNavigate();
      return (
        <button onClick={() => navigate({ to: '/users/$userId', params: { userId: '2' } })}>
          User 2
        </button>
      );
    }

    const router = createStoryRouter({
      Story,
      context: fakeContext(user, { params: { userId: '1' } }),
    });
    await router.load();
    render(<RouterProvider router={router as any} />);
    expect(router.state.location.pathname).toBe('/users/1');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'User 2' }));
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/users/2');
      expect(onNavigate).toHaveBeenCalledTimes(1);
      expect(onNavigate).toHaveBeenCalledWith({ to: '/users/2', from: '/users/1' });
    });
  });

  it('initial /guarded beforeLoad redirect -> /login', async () => {
    const root = createRootRoute();
    const guarded = createRoute({
      path: '/guarded',
      getParentRoute: () => root,
      beforeLoad: () => {
        throw redirect({ to: '/login' });
      },
    });
    const login = createRoute({
      path: '/login',
      getParentRoute: () => root,
      component: () => <p>Login</p>,
    });
    root.addChildren([guarded, login]);

    const router = createStoryRouter({
      Story: () => <p>Guarded story</p>,
      context: fakeContext(guarded, { path: '/guarded' }),
    });
    expect(router.state.location.pathname).toBe('/guarded');
    await router.load();
    render(<RouterProvider router={router as any} />);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
      expect(screen.getByText('Login').isConnected).toBe(true);
    });
  });
});
