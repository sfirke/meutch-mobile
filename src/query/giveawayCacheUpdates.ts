import type { QueryClient } from '@tanstack/react-query';

import { itemKeys, messageKeys } from '../lib/queryKeys';
import { markItemListsStale } from './itemCacheUpdates';

/**
 * Shared cache update for every giveaway mutation. The item detail and the
 * interest list refetch now if mounted. Item lists and the feed are only
 * marked stale (reads are rate-limited). Messages are marked stale too, and
 * mounted threads refetch, since the server posts system messages into them.
 */
export function invalidateGiveawayCaches(
  queryClient: QueryClient,
  itemId: string,
) {
  const interestsKey = itemKeys.giveawayInterests(itemId);

  // Runs first: it also matches the interests key, which the active
  // invalidation below then refetches if mounted.
  markItemListsStale(queryClient, itemKeys.detail(itemId));

  void queryClient.invalidateQueries({ queryKey: itemKeys.detail(itemId) });
  void queryClient.invalidateQueries({ queryKey: interestsKey });

  void queryClient.invalidateQueries({
    queryKey: messageKeys.all,
    refetchType: 'none',
  });

  void queryClient.invalidateQueries({
    queryKey: [...messageKeys.all, 'thread'],
  });
}
