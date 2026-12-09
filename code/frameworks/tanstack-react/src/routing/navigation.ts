import type { AnyRootRoute, Router } from '@tanstack/react-router';

import { onNavigate } from '../export-mocks/spies.ts';

type RouteMatch =
  | { routeParams: Record<string, unknown>; foundRoute?: { id: string } }
  | [matchedRoutes: unknown, rawParams: Record<string, unknown>, foundRoute?: { id: string }];

export function keepNavigationOnStoryRoute(router: Router<AnyRootRoute>): void {
  // Document navigations bypass history blockers, so intercept them on navigate.
  const navigate = router.navigate.bind(router);
  router.navigate = (options): Promise<void> => {
    let absoluteHref: string | undefined;
    if (options.href !== undefined) {
      try {
        new URL(options.href);
        absoluteHref = options.href;
      } catch {}
    }
    if (options.reloadDocument || absoluteHref !== undefined) {
      onNavigate({
        to:
          absoluteHref ??
          router.buildLocation(options as Parameters<typeof router.buildLocation>[0]).href,
        from: router.latestLocation.href,
      });
      return Promise.resolve();
    }
    return navigate(options);
  };

  // Redirects thrown from beforeLoad or a loader ignore blockers, so they still go through
  router.history.block({
    enableBeforeUnload: false,
    blockerFn: ({ currentLocation, nextLocation }) => {
      onNavigate({ to: nextLocation.href, from: currentLocation.href });
      const nextId = completeRouteId(router, nextLocation.pathname);
      const currentId = completeRouteId(router, currentLocation.pathname);
      return nextId === undefined || nextId !== currentId;
    },
  });
}

function completeRouteId(router: Router<AnyRootRoute>, pathname: string): string | undefined {
  // Route matches can be returned as an object or a tuple.
  const match: RouteMatch = router.getMatchedRoutes(pathname);
  const params = Array.isArray(match) ? match[1] : match.routeParams;
  const route = Array.isArray(match) ? match[2] : match.foundRoute;
  return '**' in params ? undefined : route?.id;
}
