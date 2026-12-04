import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  changeRecipient,
  selectRecipient,
  type RecipientMutationResponse,
  type RecipientSelection,
} from '../lib/giveaways';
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
    onSuccess: () => invalidateGiveawayCaches(queryClient, itemId),
  });
}
