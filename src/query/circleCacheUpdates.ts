import { type QueryClient } from '@tanstack/react-query';

import { circleKeys } from '../lib/queryKeys';

/**
 * Refetches the circle on screen and its join requests, and marks the other
 * circle queries stale without refetching, since reads are rate-limited.
 */
export function refreshCircleCaches(queryClient: QueryClient, id: string) {
  void queryClient.invalidateQueries({ queryKey: circleKeys.detail(id) });
  void queryClient.invalidateQueries({ queryKey: circleKeys.joinRequests(id) });
  void queryClient.invalidateQueries({
    queryKey: circleKeys.all,
    refetchType: 'none',
  });
}
