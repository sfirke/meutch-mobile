import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { MessageSummary } from '../lib/messages';
import { requestKeys } from '../lib/queryKeys';
import { respondToRequest } from '../lib/requests';
import { useSession } from '../session/SessionProvider';
import { markMessagesStale } from './requestCacheUpdates';

/** Sends a message offering `itemId` in answer to a request. */
export function useRespondToRequestMutation(requestId: string, itemId: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<MessageSummary, Error, string>({
    mutationFn: (body) =>
      respondToRequest(authenticatedApiFetch, requestId, itemId, body),
    // Responding has no idempotency token, so a retry after a lost response
    // could send the message twice.
    retry: 0,
    onSuccess: () => {
      void markMessagesStale(queryClient);
      // The owner's conversation list on the detail can change.
      void queryClient.invalidateQueries({
        queryKey: requestKeys.detail(requestId),
        exact: true,
        refetchType: 'none',
      });
    },
  });
}
