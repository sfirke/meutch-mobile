import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import {
  fetchCircleJoinRequests,
  type CircleJoinRequest,
  type CircleJoinRequestPage,
} from '../lib/circles';
import { circleKeys } from '../lib/queryKeys';
import { useSession } from '../session/SessionProvider';

/** Pending join requests for a circle the member administers. */
export function useCircleJoinRequestsQuery(id: string, enabled: boolean) {
  const { authenticatedApiFetch } = useSession();

  const query = useInfiniteQuery({
    queryKey: circleKeys.joinRequests(id),
    queryFn: ({ pageParam, signal }) =>
      fetchCircleJoinRequests(authenticatedApiFetch, id, {
        page: pageParam,
        signal,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage: CircleJoinRequestPage): number | undefined =>
      lastPage.pagination.has_next &&
      lastPage.pagination.page < lastPage.pagination.pages
        ? lastPage.pagination.page + 1
        : undefined,
    enabled,
  });

  const joinRequests = useMemo((): CircleJoinRequest[] => {
    const seen = new Set<string>();

    return (query.data?.pages ?? [])
      .flatMap((page) => page.join_requests)
      .filter((request) => {
        if (seen.has(request.id)) return false;
        seen.add(request.id);
        return true;
      });
  }, [query.data]);

  const total = query.data?.pages[0]?.pagination.total;

  return { ...query, joinRequests, total };
}
