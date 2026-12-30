import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';

import { isApiError } from '../lib/api';
import { requestKeys } from '../lib/queryKeys';
import {
  fulfillRequest,
  type RequestDetailResponse,
  type RequestStatusResult,
} from '../lib/requests';
import { useSession } from '../session/SessionProvider';
import { markRequestListsStale } from './requestCacheUpdates';

function refreshRequestDetail(queryClient: QueryClient, id: string) {
  return queryClient.invalidateQueries({
    queryKey: requestKeys.detail(id),
    exact: true,
    refetchType: 'active',
  });
}

/** Marks a request as found (`fulfilled` in the API). */
export function useFulfillRequestMutation(id: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<RequestStatusResult, Error, void>({
    mutationFn: () => fulfillRequest(authenticatedApiFetch, id),
    retry: 0,
    onSuccess: () => {
      // Drop the stale owner buttons now; the refetch below confirms.
      queryClient.setQueryData<RequestDetailResponse>(
        requestKeys.detail(id),
        (old) =>
          old
            ? {
                ...old,
                request: {
                  ...old.request,
                  status: 'fulfilled',
                  fulfilled_at: new Date().toISOString(),
                },
              }
            : old,
      );
      void markRequestListsStale(queryClient, requestKeys.detail(id));
      void refreshRequestDetail(queryClient, id);
    },
    // The request moved on (already found, deleted); show the real state.
    onError: (error) => {
      if (isApiError(error) && [400, 404, 409].includes(error.status)) {
        void refreshRequestDetail(queryClient, id);
      }
    },
  });
}
