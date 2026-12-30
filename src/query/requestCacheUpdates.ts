import {
  hashKey,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';

import { feedKeys, messageKeys, requestKeys } from '../lib/queryKeys';
import type { RequestDetailResponse, RequestSummary } from '../lib/requests';

// Lists are marked stale without refetching: the API allows 60 reads a
// minute, and list screens refetch on focus (`useRefreshOnFocus`), so a burst
// of refetches from screens mounted underneath would only eat into the limit.

/**
 * Marks request lists, request details, and the feed stale without
 * refetching. `exceptKey` is left alone (the detail entry the caller just
 * wrote), so a fresh merge is not marked stale and refetched needlessly.
 */
export function markRequestListsStale(
  queryClient: QueryClient,
  exceptKey?: QueryKey,
): Promise<void> {
  const exceptHash = exceptKey ? hashKey(exceptKey) : null;

  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: requestKeys.all,
      predicate: (query) => query.queryHash !== exceptHash,
      refetchType: 'none',
    }),
    queryClient.invalidateQueries({
      queryKey: feedKeys.all,
      refetchType: 'none',
    }),
  ]).then(() => undefined);
}

/**
 * Writes a request returned by a mutation into its cached detail, keeping the
 * cached conversations. With no cached detail, the entry (if any) is only
 * marked stale so it refetches on its next mount.
 */
export function writeRequestDetail(
  queryClient: QueryClient,
  request: RequestSummary,
): void {
  const key = requestKeys.detail(request.id);
  const cached = queryClient.getQueryData<RequestDetailResponse>(key);

  if (cached) {
    queryClient.setQueryData<RequestDetailResponse>(key, {
      ...cached,
      request,
    });
    return;
  }

  void queryClient.invalidateQueries({
    queryKey: key,
    exact: true,
    refetchType: 'none',
  });
}

/** Drops a request's cached detail, e.g. after it is deleted. */
export function removeRequestDetail(
  queryClient: QueryClient,
  id: string,
): void {
  queryClient.removeQueries({ queryKey: requestKeys.detail(id), exact: true });
}

/** Marks inbox, threads, and the unread count stale without refetching. */
export function markMessagesStale(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    queryKey: messageKeys.all,
    refetchType: 'none',
  });
}
