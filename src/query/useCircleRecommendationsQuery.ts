import { useQuery } from '@tanstack/react-query';

import { fetchCircleRecommendations } from '../lib/circles';
import { circleKeys } from '../lib/queryKeys';
import { useSession } from '../session/SessionProvider';

export type UseCircleRecommendationsQueryOptions = {
  /** Defaults to `true`. */
  enabled?: boolean;
};

/**
 * Suggested circles for onboarding, in the server's order. Sits under
 * `circleKeys.all`, so joining or leaving a circle marks it stale.
 */
export function useCircleRecommendationsQuery(
  limit?: number,
  options?: UseCircleRecommendationsQueryOptions,
) {
  const { authenticatedApiFetch } = useSession();

  return useQuery({
    queryKey: circleKeys.recommendations(limit),
    queryFn: ({ signal }) =>
      fetchCircleRecommendations(authenticatedApiFetch, limit, { signal }),
    enabled: options?.enabled ?? true,
  });
}
