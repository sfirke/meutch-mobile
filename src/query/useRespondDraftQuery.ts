import { useQuery } from '@tanstack/react-query';

import { requestKeys } from '../lib/queryKeys';
import { fetchRespondDraft, type RespondDraft } from '../lib/requests';
import { useSession } from '../session/SessionProvider';

/** The suggested message for offering `itemId` in answer to a request. */
export function useRespondDraftQuery(requestId: string, itemId: string) {
  const { authenticatedApiFetch } = useSession();

  return useQuery<RespondDraft>({
    queryKey: requestKeys.respondDraft(requestId, itemId),
    queryFn: () => fetchRespondDraft(authenticatedApiFetch, requestId, itemId),
    enabled: requestId !== '' && itemId !== '',
    // Cheap, and the warnings must match the item and request as they are now.
    staleTime: 0,
  });
}
