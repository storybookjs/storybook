// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRootRoute, createRoute, redirect } from '@tanstack/react-router';

import { onNavigate } from '../export-mocks/spies.ts';
import { createStoryRouter } from './decorator.tsx';

type StoryContext = Parameters<typeof createStoryRouter>[0]['context'];

function fakeContext(
  route: unknown,
  extraRouterParams: Record<string, unknown> = {}
): StoryContext {
  return {
    id: 'test--navigation',
    parameters: { tanstack: { router: { route, ...extraRouterParams } } },
  } as unknown as StoryContext;
}

describe('story router navigation without rendering', () => {
  beforeEach(() => {
    onNavigate.mockClear();
  });

  it.each([
    {
      name: 'navigate to /about -> resolves, recorded once and /posts retained',
      options: { to: '/about' },
      to: '/about',
      expectedHref: '/posts',
      expectedSearch: {},
    },
    {
      name: 'navigate to /posts/missing -> resolves, recorded once and /posts retained',
      options: { to: '/posts/missing' },
      to: '/posts/missing',
      expectedHref: '/posts',
      expectedSearch: {},
    },
    {
      name: 'navigate to /posts?page=2 -> resolves, recorded once and search updated',
      options: { to: '/posts', search: { page: 2 } },
      to: '/posts?page=2',
      expectedHref: '/posts?page=2',
      expectedSearch: { page: 2 },
    },
  ])(
    '$name',
    async ({ options, to, expectedHref, expectedSearch }) => {
      const root = createRootRoute();
      const posts = createRoute({
        path: '/posts',
        getParentRoute: () => root,
        validateSearch: (search: Record<string, unknown>) => ({
          page: typeof search.page === 'number' ? search.page : undefined,
        }),
      });
      const about = createRoute({ path: '/about', getParentRoute: () => root });
      root.addChildren([posts, about]);
      const router = createStoryRouter({
        Story: () => null,
        context: fakeContext(posts, { path: '/posts' }),
      });
      await router.load();
      const unsubscribe = router.history.subscribe(() => {
        void router.load();
      });

      try {
        await expect(router.navigate<typeof router, string>(options)).resolves.toBeUndefined();

        expect(onNavigate.mock.calls).toEqual([[{ to, from: '/posts' }]]);
        expect(router.state.location.pathname).toBe('/posts');
        expect(router.state.location.href).toBe(expectedHref);
        expect(router.state.location.search).toEqual(expectedSearch);
      } finally {
        unsubscribe();
      }
    },
    1000
  );

  it.each([
    {
      name: 'initial /guarded beforeLoad redirect -> /login',
      path: '/guarded',
      navigate: false,
      expectedCalls: [],
    },
    {
      name: 'navigate to /posts?page=9 -> beforeLoad redirect followed to /login',
      path: '/posts',
      navigate: true,
      expectedCalls: [[{ to: '/posts?page=9', from: '/posts' }]],
    },
  ])('$name', async ({ path, navigate, expectedCalls }) => {
    const root = createRootRoute();
    const route = createRoute({
      path,
      getParentRoute: () => root,
      validateSearch: (search: Record<string, unknown>) => ({
        page: typeof search.page === 'number' ? search.page : undefined,
      }),
      beforeLoad: ({ search }) => {
        if (path === '/guarded' || search.page === 9) {
          throw redirect({ to: '/login' });
        }
      },
    });
    const login = createRoute({ path: '/login', getParentRoute: () => root });
    root.addChildren([route, login]);
    const router = createStoryRouter({
      Story: () => null,
      context: fakeContext(route, { path }),
    });
    expect(router.state.location.pathname).toBe(path);
    await router.load();
    const unsubscribe = router.history.subscribe(() => {
      void router.load();
    });

    try {
      if (navigate) {
        await expect(
          router.navigate({ to: '/posts', search: { page: 9 } })
        ).resolves.toBeUndefined();
      }
      await vi.waitFor(() => {
        expect(router.state.location.pathname).toBe('/login');
      });
      expect(router.state.location.href).toBe('/login');
      expect(router.history.location.href).toBe('/login');
      expect(onNavigate.mock.calls).toEqual(expectedCalls);
    } finally {
      unsubscribe();
    }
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

    await vi.waitFor(() => {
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
      name: 'navigate to /posts?page=2 with reloadDocument -> resolves, recorded and document retained',
      options: { to: '/posts', search: { page: 2 }, reloadDocument: true },
      to: '/posts?page=2',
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

    await expect(router.navigate<typeof router, string>(options)).resolves.toBeUndefined();

    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith({ to, from: '/posts' });
    expect(window.location.href).toBe(documentHref);
    expect(router.state.location.pathname).toBe('/posts');
    expect(router.history.location.pathname).toBe('/posts');
  });

  it.each([{ name: 'tuple matches -> same-route search updated and /about blocked' }])(
    '$name',
    async () => {
      const root = createRootRoute();
      const posts = createRoute({
        path: '/posts',
        getParentRoute: () => root,
        validateSearch: (search: Record<string, unknown>) => ({
          page: typeof search.page === 'number' ? search.page : undefined,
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
        await vi.waitFor(() => {
          expect(onNavigate).toHaveBeenCalledTimes(1);
          expect(onNavigate).toHaveBeenNthCalledWith(1, {
            to: '/posts?page=2',
            from: '/posts',
          });
          expect(router.history.location.href).toBe('/posts?page=2');
        });

        router.history.push('/about');
        await vi.waitFor(() => {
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
    }
  );
});
