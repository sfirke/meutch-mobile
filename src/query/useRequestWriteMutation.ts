import { useMutation, useQueryClient } from '@tanstack/react-query';

import { requestKeys } from '../lib/queryKeys';
import {
  createRequest,
  updateRequest,
  type RequestSummary,
  type RequestWriteInput,
} from '../lib/requests';
import { useSession } from '../session/SessionProvider';
import {
  markRequestListsStale,
  writeRequestDetail,
} from './requestCacheUpdates';

/** Posts a request, or updates one when `id` is given. */
export function useRequestWriteMutation(id?: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<RequestSummary, Error, RequestWriteInput>({
    mutationFn: (input) =>
      id === undefined
        ? createRequest(authenticatedApiFetch, input)
        : updateRequest(authenticatedApiFetch, id, input),
    // Creating a request has no idempotency token, so a retry after a lost
    // response could post it twice.
    retry: 0,
    onSuccess: (request) => {
      writeRequestDetail(queryClient, request);
      void markRequestListsStale(queryClient, requestKeys.detail(request.id));
    },
  });
}
