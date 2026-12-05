import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  changeRecipient,
  selectRecipient,
  type RecipientMutationResponse,
  type RecipientSelection,
} from '../lib/giveaways';
import { isApiError } from '../lib/api';
import { itemKeys } from '../lib/queryKeys';
import type { ItemDetailResponse } from '../lib/items';
import { useSession } from '../session/SessionProvider';
import { invalidateGiveawayCaches } from './giveawayCacheUpdates';

export type RecipientMutationVariables = {
  mode: 'select' | 'change';
  selection: RecipientSelection;
};

/** Select or change a giveaway recipient, then refresh the giveaway caches. */
export function useRecipientMutation(itemId: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<
    RecipientMutationResponse,
    Error,
    RecipientMutationVariables
  >({
    mutationFn: ({ mode, selection }) =>
      (mode === 'select' ? selectRecipient : changeRecipient)(
        authenticatedApiFetch,
        itemId,
        selection,
      ),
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
