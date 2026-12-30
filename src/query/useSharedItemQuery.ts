import { useQuery, useQueryClient } from '@tanstack/react-query';

import { fetchSharedItem } from '../lib/items';
import { itemKeys } from '../lib/queryKeys';
import { useSession } from '../session/SessionProvider';

/** Resolves a share link to the item detail route for this viewer. */
export function useSharedItemQuery(shareToken: string | undefined) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();
  const token = shareToken ?? '';

  return useQuery({
    queryKey: itemKeys.shared(token),
    queryFn: async ({ signal }) => {
      const response = await fetchSharedItem(authenticatedApiFetch, token, {
        signal,
      });
      const { item, viewer } = response;
      // Someone who can open the item anyway doesn't need the link's token.
      const needsToken =
        !viewer.is_owner &&
        !viewer.shares_circle_with_owner &&
        !viewer.is_active_borrower;

      // Saves item detail from asking for the same thing again.
      queryClient.setQueryData(
        itemKeys.detail(item.id, needsToken ? token : undefined),
        response,
      );

      return {
        itemId: item.id,
        shareToken: needsToken ? token : undefined,
      };
    },
    enabled: token !== '',
  });
}
