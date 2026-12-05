import { useMutation, useQueryClient } from '@tanstack/react-query';

import { deleteRequest, type RequestStatusResult } from '../lib/requests';
import { useSession } from '../session/SessionProvider';
import {
  markRequestListsStale,
  removeRequestDetail,
} from './requestCacheUpdates';

export function useDeleteRequestMutation(id: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<RequestStatusResult, Error, void>({
    mutationFn: () => deleteRequest(authenticatedApiFetch, id),
    retry: 0,
    onSuccess: () => {
      // Removed first, so the stale-marking below can't refetch it.
      removeRequestDetail(queryClient, id);
      void markRequestListsStale(queryClient);
    },
  });
}
