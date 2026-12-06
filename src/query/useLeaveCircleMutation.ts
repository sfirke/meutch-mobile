import { useMutation, useQueryClient } from '@tanstack/react-query';

import { leaveCircle } from '../lib/circleWrites';
import { circleKeys } from '../lib/queryKeys';
import { useSession } from '../session/SessionProvider';
import { markItemListsStale } from './itemCacheUpdates';

export function useLeaveCircleMutation(id: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<{ circle_deleted: boolean }, Error, void>({
    mutationFn: () => leaveCircle(authenticatedApiFetch, id),
    onSuccess: () => {
      // The screen closes after leaving, so nothing needs refetching now.
      queryClient.removeQueries({ queryKey: circleKeys.joinRequests(id) });
      // Prefix match: also marks `hasAny` and the recommendations stale.
      void queryClient.invalidateQueries({
        queryKey: circleKeys.all,
        refetchType: 'none',
      });
      markItemListsStale(queryClient);
    },
  });
}
