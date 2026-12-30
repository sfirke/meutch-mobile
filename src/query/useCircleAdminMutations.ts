import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  decideJoinRequest,
  performMemberAction,
  type CircleMemberAction,
  type JoinRequestDecision,
} from '../lib/circleWrites';
import { useSession } from '../session/SessionProvider';
import { refreshCircleCaches } from './circleCacheUpdates';

export type JoinRequestDecisionInput = {
  requestId: string;
  decision: JoinRequestDecision;
  /** Rejections only; the requester sees it as from the circle's admins. */
  message?: string;
};

export function useJoinRequestDecisionMutation(circleId: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<{ status: string }, Error, JoinRequestDecisionInput>({
    mutationFn: ({ requestId, decision, message }) =>
      decideJoinRequest(
        authenticatedApiFetch,
        circleId,
        requestId,
        decision,
        message,
      ),
    onSuccess: () => refreshCircleCaches(queryClient, circleId),
  });
}

export type MemberActionInput = {
  userId: string;
  action: CircleMemberAction;
};

export function useCircleMemberActionMutation(circleId: string) {
  const { authenticatedApiFetch } = useSession();
  const queryClient = useQueryClient();

  return useMutation<void, Error, MemberActionInput>({
    mutationFn: ({ userId, action }) =>
      performMemberAction(authenticatedApiFetch, circleId, userId, action),
    onSuccess: () => refreshCircleCaches(queryClient, circleId),
  });
}
