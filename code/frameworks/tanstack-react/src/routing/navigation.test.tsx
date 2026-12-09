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
    {
      name: 'Link to /about with reloadDocument -> recorded, story and document retained',
      link: 'Reload about',
      to: '/about',
      href: '/posts',
    },
  ])('$name', async ({ link, to, href }) => {
    const documentHref = window.location.href;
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
          <Link to="/about" reloadDocument>
            Reload about
          </Link>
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
      expect(window.location.href).toBe(documentHref);
    });
  });

  it.each([
    {
      name: 'navigate to /about -> resolves, recorded once and /posts retained',
      to: '/about',
    },
    {
      name: 'navigate to /posts/missing -> resolves, recorded once and /posts retained',
      to: '/posts/missing',
    },
  ])(
    '$name',
    async ({ to }) => {
      const root = createRootRoute();
      const posts = createRoute({ path: '/posts', getParentRoute: () => root });
      const about = createRoute({ path: '/about', getParentRoute: () => root });
      root.addChildren([posts, about]);
      const router = createStoryRouter({
        Story: () => <p>Posts story</p>,
        context: fakeContext(posts, { path: '/posts' }),
      });
      await router.load();
      render(<RouterProvider router={router} />);
      await screen.findByText('Posts story');

      await expect(router.navigate({ to })).resolves.toBeUndefined();

      expect(onNavigate).toHaveBeenCalledTimes(1);
      expect(onNavigate).toHaveBeenCalledWith({ to, from: '/posts' });
      expect(router.state.location.pathname).toBe('/posts');
      expect(router.state.location.href).toBe('/posts');
    },
    1000
  );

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

describe('story router navigation without rendering', () => {
  beforeEach(() => {
    onNavigate.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it.each([
    {
      name: 'navigate to /posts?page=2 -> resolves, recorded once and search updated',
      options: { to: '/posts', search: { page: 2 } },
      to: '/posts?page=2',
      expectedHref: '/posts?page=2',
      mount: true,
    },
  ])('$name', async ({ options, to, expectedHref, mount }) => {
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
      Story: () => null,
      context: fakeContext(posts, { path: '/posts' }),
    });
    await router.load();
    if (mount) {
      render(<RouterProvider router={router} />);
    }

    await act(async () => {
      await expect(router.navigate(options)).resolves.toBeUndefined();
    });

    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith({ to, from: '/posts' });
    expect(router.state.location.pathname).toBe('/posts');
    expect(router.state.location.href).toBe(expectedHref);
  });

  it('navigate to /posts?page=9 -> beforeLoad redirect followed to /login', async () => {
    const root = createRootRoute();
    const posts = createRoute({
      path: '/posts',
      getParentRoute: () => root,
      validateSearch: (search: Record<string, unknown>) => ({
        page: (search.page as number) ?? undefined,
      }),
      beforeLoad: ({ search }) => {
        if (search.page === 9) {
          throw redirect({ to: '/login' });
        }
      },
    });
    const login = createRoute({ path: '/login', getParentRoute: () => root });
    root.addChildren([posts, login]);
    const router = createStoryRouter({
      Story: () => null,
      context: fakeContext(posts, { path: '/posts' }),
    });
    await router.load();
    render(<RouterProvider router={router} />);

    await act(async () => {
      await router.navigate({ to: '/posts', search: { page: 9 } });
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
  });

  it.each([
    {
      name: '/posts/missing -> recorded and /posts retained',
      routePath: '/posts',
      from: '/posts',
      to: '/posts/missing',
      expectedHref: '/posts',
      expectedPathname: '/posts',
      expectedHash: '',
    },
    {
      name: '/posts#details -> recorded and hash updated',
      routePath: '/posts',
      from: '/posts',
      to: '/posts#details',
      expectedHref: '/posts#details',
      expectedPathname: '/posts',
      expectedHash: 'details',
    },
    {
      name: '/files/a.txt -> /files/b/c.txt on /files/$ -> recorded and pathname updated',
      routePath: '/files/$',
      from: '/files/a.txt',
      to: '/files/b/c.txt',
      expectedHref: '/files/b/c.txt',
      expectedPathname: '/files/b/c.txt',
      expectedHash: '',
    },
  ])('$name', async ({ routePath, from, to, expectedHref, expectedPathname, expectedHash }) => {
    const root = createRootRoute();
    const route = createRoute({ path: routePath, getParentRoute: () => root });
    root.addChildren([route]);
    const router = createStoryRouter({
      Story: () => null,
      context: fakeContext(route, { path: from }),
    });
    await router.load();

    router.history.push(to);

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledTimes(1);
      expect(onNavigate).toHaveBeenCalledWith({ to, from });
      expect(router.history.location.href).toBe(expectedHref);
    });
    await router.load();
    expect(router.state.location.pathname).toBe(expectedPathname);
    expect(router.state.location.hash).toBe(expectedHash);
  });

  it.each([
    {
      name: 'navigate to /about with reloadDocument -> resolves, recorded and document retained',
      options: { to: '/about', reloadDocument: true },
      to: '/about',
    },
    {
      name: 'navigate to an absolute href -> resolves, recorded and document retained',
      options: { href: 'https://example.com/docs' },
      to: 'https://example.com/docs',
    },
  ])('$name', async ({ options, to }) => {
    const root = createRootRoute();
    const posts = createRoute({ path: '/posts', getParentRoute: () => root });
    const about = createRoute({ path: '/about', getParentRoute: () => root });
    root.addChildren([posts, about]);
    const router = createStoryRouter({
      Story: () => null,
      context: fakeContext(posts, { path: '/posts' }),
    });
    await router.load();
    const documentHref = window.location.href;

    await expect(router.navigate(options)).resolves.toBeUndefined();

    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith({ to, from: '/posts' });
    expect(window.location.href).toBe(documentHref);
    expect(router.state.location.pathname).toBe('/posts');
    expect(router.history.location.pathname).toBe('/posts');
  });

  it('tuple matches -> same-route search updated and /about blocked', async () => {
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
      Story: () => null,
      context: fakeContext(posts, { path: '/posts' }),
    });
    await router.load();
    const getMatchedRoutes = router.getMatchedRoutes;
    // Newer router versions return a tuple.
    router.getMatchedRoutes = ((pathname: string) => {
      const r = getMatchedRoutes(pathname);
      return [r.matchedRoutes, r.routeParams, r.foundRoute];
    }) as unknown as typeof getMatchedRoutes;

    try {
      router.history.push('/posts?page=2');
      await waitFor(() => {
        expect(onNavigate).toHaveBeenCalledTimes(1);
        expect(onNavigate).toHaveBeenNthCalledWith(1, {
          to: '/posts?page=2',
          from: '/posts',
        });
        expect(router.history.location.href).toBe('/posts?page=2');
      });

      router.history.push('/about');
      await waitFor(() => {
        expect(onNavigate).toHaveBeenCalledTimes(2);
        expect(onNavigate).toHaveBeenNthCalledWith(2, {
          to: '/about',
          from: '/posts?page=2',
        });
        expect(router.history.location.href).toBe('/posts?page=2');
      });
    } finally {
      router.getMatchedRoutes = getMatchedRoutes;
    }

    await router.load();
    expect(router.state.location.href).toBe('/posts?page=2');
    expect(router.state.location.search).toEqual({ page: 2 });
  });
});
