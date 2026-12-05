import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  performGiveawayAction,
  type GiveawayAction,
  type GiveawayItemResponse,
} from '../lib/giveaways';
import { isApiError } from '../lib/api';
import { itemKeys } from '../lib/queryKeys';
import type { ItemDetailResponse } from '../lib/items';
import { useSession } from '../session/SessionProvider';
import { invalidateGiveawayCaches } from './giveawayCacheUpdates';

/** Release, confirm handoff, or mark given away, then refresh the caches. */
export function useGiveawayActionMutation(itemId: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<GiveawayItemResponse, Error, GiveawayAction>({
    mutationFn: (action) =>
      performGiveawayAction(authenticatedApiFetch, itemId, action),
    onSuccess: (response) => {
      // Drop stale owner buttons now; the refetch below confirms.
      queryClient.setQueryData<ItemDetailResponse>(
        itemKeys.detail(itemId),
        (old) => (old ? { ...old, item: response.item } : old),
      );
      invalidateGiveawayCaches(queryClient, itemId);
    },
    // The item state moved on; refresh so the screen shows the real state.
    onError: (error) => {
      if (isApiError(error) && [400, 404, 409].includes(error.status)) {
        invalidateGiveawayCaches(queryClient, itemId);
      }
    },
  });
}
