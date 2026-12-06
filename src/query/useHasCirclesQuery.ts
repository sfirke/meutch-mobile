import { useQuery } from '@tanstack/react-query';

import type { ApiFetch } from '../lib/api';
import { fetchHasCircles } from '../lib/circles';
import { circleKeys } from '../lib/queryKeys';
import { useSession } from '../session/SessionProvider';

// Circle membership changes rarely, and the probe only exists to disambiguate
// an empty item list, so it can stay fresh for a long while.
const HAS_CIRCLES_STALE_TIME = 10 * 60 * 1000;

export type UseHasCirclesQueryOptions = {
  enabled: boolean;
};

/**
 * The probe's key, fetcher and freshness, shared with callers outside a
 * component (the sign-in landing) so their answer seeds the same cache entry.
 */
export function hasCirclesQueryOptions(fetchImpl: ApiFetch) {
  return {
    queryKey: circleKeys.hasAny(),
    queryFn: ({ signal }: { signal?: AbortSignal }) =>
      fetchHasCircles(fetchImpl, { signal }),
    staleTime: HAS_CIRCLES_STALE_TIME,
  };
}

export function useHasCirclesQuery({ enabled }: UseHasCirclesQueryOptions) {
  const { authenticatedApiFetch } = useSession();

  return useQuery({
    ...hasCirclesQueryOptions(authenticatedApiFetch),
    enabled,
  });
}
