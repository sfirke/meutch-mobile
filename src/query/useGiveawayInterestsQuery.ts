import { useQuery } from '@tanstack/react-query';

import {
  fetchGiveawayInterests,
  type GiveawayInterestCollection,
} from '../lib/giveaways';
import { itemKeys } from '../lib/queryKeys';
import { useSession } from '../session/SessionProvider';

/** The owner's interest list and available actions for a giveaway item. */
export function useGiveawayInterestsQuery(
  itemId: string,
  options?: { enabled?: boolean },
) {
  const { authenticatedApiFetch } = useSession();

  return useQuery<GiveawayInterestCollection, Error>({
    queryKey: itemKeys.giveawayInterests(itemId),
    queryFn: ({ signal }) =>
      fetchGiveawayInterests(authenticatedApiFetch, itemId, { signal }),
    enabled: options?.enabled ?? true,
  });
}
