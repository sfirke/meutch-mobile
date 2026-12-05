import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  createCircle,
  updateCircle,
  type CircleMutationResponse,
  type CircleWriteInput,
} from '../lib/circleWrites';
import { circleKeys } from '../lib/queryKeys';
import { useSession } from '../session/SessionProvider';
import { markItemListsStale } from './itemCacheUpdates';

/** Creates a circle, or updates one when `id` is given. */
export function useCircleWriteMutation(id?: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<CircleMutationResponse, Error, CircleWriteInput>({
    mutationFn: (input) =>
      id === undefined
        ? createCircle(authenticatedApiFetch, input)
        : updateCircle(authenticatedApiFetch, id, input),
    onSuccess: (response) => {
      void queryClient.invalidateQueries({
        queryKey: circleKeys.detail(response.circle.id),
      });
      void queryClient.invalidateQueries({
        queryKey: circleKeys.all,
        refetchType: 'none',
      });
      // A new circle's creator is a member, so their lists can change.
      if (id === undefined) markItemListsStale(queryClient);
    },
  });
}
