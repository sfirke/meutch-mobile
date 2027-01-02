import { useMutation } from '@tanstack/react-query';

import { createItemShareLink } from '../lib/items';
import { useSession } from '../session/SessionProvider';

export function useCreateItemShareLinkMutation(itemId: string) {
  const { authenticatedApiFetch } = useSession();

  return useMutation<string, Error, void>({
    mutationFn: () => createItemShareLink(authenticatedApiFetch, itemId),
  });
}
