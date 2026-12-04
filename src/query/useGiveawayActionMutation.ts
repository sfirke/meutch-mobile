import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  performGiveawayAction,
  type GiveawayAction,
  type GiveawayItemResponse,
} from '../lib/giveaways';
import { useSession } from '../session/SessionProvider';
import { invalidateGiveawayCaches } from './giveawayCacheUpdates';

/** Release, confirm handoff, or mark given away, then refresh the caches. */
export function useGiveawayActionMutation(itemId: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<GiveawayItemResponse, Error, GiveawayAction>({
    mutationFn: (action) =>
      performGiveawayAction(authenticatedApiFetch, itemId, action),
    onSuccess: () => invalidateGiveawayCaches(queryClient, itemId),
  });
}
