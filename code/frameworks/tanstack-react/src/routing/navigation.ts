import type { AnyRootRoute, Router } from '@tanstack/react-router';

import { onNavigate } from '../export-mocks/spies.ts';

export function keepNavigationOnStoryRoute(router: Router<AnyRootRoute>): void {
  // Redirects thrown from beforeLoad or a loader ignore blockers, so they still go through
  router.history.block({
    enableBeforeUnload: false,
    blockerFn: ({ currentLocation, nextLocation }) => {
      onNavigate({ to: nextLocation.href, from: currentLocation.href });
      const nextRoute = router.getMatchedRoutes(nextLocation.pathname).foundRoute;
      const currentRoute = router.getMatchedRoutes(currentLocation.pathname).foundRoute;
      return !nextRoute || nextRoute.id !== currentRoute?.id;
    },
  });
}
