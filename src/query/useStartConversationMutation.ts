import { useMutation, useQueryClient } from '@tanstack/react-query';

import { isUnconfirmedWriteError } from '../lib/api';
import {
  startConversation,
  type ConversationSubject,
  type MessageSummary,
} from '../lib/messages';
import { itemKeys, messageKeys } from '../lib/queryKeys';
import { usePush } from '../push/PushProvider';
import { useSession } from '../session/SessionProvider';

export function useStartConversationMutation(subject: ConversationSubject) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();
  const { suggest } = usePush();

  return useMutation<MessageSummary, Error, string>({
    mutationFn: (body) =>
      startConversation(authenticatedApiFetch, subject, body),
    onSuccess: () => {
      suggest();
      // The new message lands in the inbox, possibly as a new conversation.
      void queryClient.invalidateQueries({ queryKey: messageKeys.all });

      // Messaging about a giveaway can register the viewer's interest.
      if ('itemId' in subject) {
        void queryClient.invalidateQueries({
          queryKey: itemKeys.detail(subject.itemId),
        });
      }
    },
    onError: (error) => {
      // It may have been sent, so let the member see whether it was.
      if (isUnconfirmedWriteError(error)) {
        void queryClient.invalidateQueries({ queryKey: messageKeys.all });
      }
    },
  });
}
