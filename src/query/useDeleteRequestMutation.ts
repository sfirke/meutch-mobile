import { useMutation, useQueryClient } from '@tanstack/react-query';

import { isApiError } from '../lib/api';
import { requestKeys } from '../lib/queryKeys';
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
    onError: (error) => {
      // 404 or 409 ("This request has already been removed."): it is gone on
      // the server, so refetch the open detail into its gone state.
      if (isApiError(error) && (error.status === 404 || error.status === 409)) {
        const detailKey = requestKeys.detail(id);

        void queryClient.invalidateQueries({
          queryKey: detailKey,
          exact: true,
          refetchType: 'active',
        });
        void markRequestListsStale(queryClient, detailKey);
      }
    },
  });
}
