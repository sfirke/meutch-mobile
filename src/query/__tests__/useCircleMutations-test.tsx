import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { circleKeys, feedKeys, itemKeys } from '../../lib/queryKeys';
import {
  createTestQueryClient,
  mockApiFetch,
  mockSession,
} from '../../test-utils/renderWithProviders';
import {
  useCircleMemberActionMutation,
  useJoinRequestDecisionMutation,
} from '../useCircleAdminMutations';
import { useCircleRecommendationsQuery } from '../useCircleRecommendationsQuery';
import { useCircleWriteMutation } from '../useCircleWriteMutation';
import { useHasCirclesQuery } from '../useHasCirclesQuery';
import { useLeaveCircleMutation } from '../useLeaveCircleMutation';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const CIRCLE_ID = 'c1111111-1111-4111-8111-111111111111';
const USER_ID = 'a2222222-2222-4222-8222-222222222222';
const REQUEST_ID = 'd3333333-3333-4333-8333-333333333333';

const circlePayload = {
  id: CIRCLE_ID,
  name: 'Oak Street Tools',
  description: null,
  circle_type: 'open',
  is_regional: false,
  regional_radius_miles: null,
  created_at: '2026-01-10T12:00:00+00:00',
  image_url: null,
  requires_join_approval: false,
  member_count: 1,
  is_member: true,
  is_admin: true,
  has_pending_join_request: false,
  pending_join_request_count: 0,
  can_view_members: true,
  is_last_member: true,
  pending_join_request: null,
  members: [],
  members_total: 1,
  members_page: 1,
  members_pages: 1,
};

const writeInput = {
  name: 'Oak Street Tools',
  description: '',
  circle_type: 'open' as const,
  location: { method: 'skip' as const },
  photo: null,
};

function setup() {
  const queryClient = createTestQueryClient();
  const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');
  const removeSpy = jest.spyOn(queryClient, 'removeQueries');
  const wrapper = function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };

  mockSession({
    authenticatedApiFetch: mockApiFetch({
      'POST /circles': { circle: circlePayload, geocoding_failed: false },
      [`PATCH /circles/${CIRCLE_ID}`]: {
        circle: circlePayload,
        geocoding_failed: false,
      },
      [`POST /circles/${CIRCLE_ID}/leave`]: { circle_deleted: false },
      // After leaving, the has-any probe answers "no circles".
      'GET /circles?membership=mine&per_page=1': {
        circles: [],
        pagination: {
          page: 1,
          per_page: 1,
          total: 0,
          pages: 0,
          has_next: false,
          has_prev: false,
        },
      },
      [`POST /circles/${CIRCLE_ID}/join-requests/${REQUEST_ID}/approve`]: {
        join_request: { id: REQUEST_ID, status: 'approved' },
      },
      [`DELETE /circles/${CIRCLE_ID}/members/${USER_ID}`]: {
        circle_id: CIRCLE_ID,
        user_id: USER_ID,
      },
    }),
  });

  return { wrapper, queryClient, invalidateSpy, removeSpy };
}

const staleCircles = { queryKey: circleKeys.all, refetchType: 'none' };

test('creating refetches the new circle and marks circle and item lists stale', async () => {
  const { wrapper, invalidateSpy } = setup();
  const { result } = renderHook(() => useCircleWriteMutation(), { wrapper });

  await act(async () => {
    await result.current.mutateAsync(writeInput);
  });

  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: circleKeys.detail(CIRCLE_ID),
  });
  expect(invalidateSpy).toHaveBeenCalledWith(staleCircles);
  expect(invalidateSpy).toHaveBeenCalledWith(
    expect.objectContaining({ queryKey: itemKeys.all, refetchType: 'none' }),
  );
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: feedKeys.all,
    refetchType: 'none',
  });
});

test('editing leaves item lists alone', async () => {
  const { wrapper, invalidateSpy } = setup();
  const { result } = renderHook(() => useCircleWriteMutation(CIRCLE_ID), {
    wrapper,
  });

  await act(async () => {
    await result.current.mutateAsync(writeInput);
  });

  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: circleKeys.detail(CIRCLE_ID),
  });
  expect(invalidateSpy).toHaveBeenCalledWith(staleCircles);
  expect(invalidateSpy).not.toHaveBeenCalledWith(
    expect.objectContaining({ queryKey: itemKeys.all }),
  );
});

test('leaving drops join requests and marks lists stale without refetching', async () => {
  const { wrapper, invalidateSpy, removeSpy } = setup();
  const { result } = renderHook(() => useLeaveCircleMutation(CIRCLE_ID), {
    wrapper,
  });

  await act(async () => {
    await result.current.mutateAsync();
  });

  expect(removeSpy).toHaveBeenCalledWith({
    queryKey: circleKeys.joinRequests(CIRCLE_ID),
  });
  expect(invalidateSpy).toHaveBeenCalledWith(staleCircles);
  expect(invalidateSpy).toHaveBeenCalledWith(
    expect.objectContaining({ queryKey: itemKeys.all, refetchType: 'none' }),
  );
  expect(invalidateSpy).not.toHaveBeenCalledWith({
    queryKey: circleKeys.detail(CIRCLE_ID),
  });
});

test('leaving marks the has-any probe and recommendations stale', async () => {
  const { wrapper, queryClient } = setup();

  queryClient.setQueryData(circleKeys.hasAny(), true);
  queryClient.setQueryData(circleKeys.recommendations(4), []);

  // Disabled observers keep the seeded entries alive (the test client's
  // gcTime is 0) without fetching them.
  const { result } = renderHook(
    () => {
      useHasCirclesQuery({ enabled: false });
      useCircleRecommendationsQuery(4, { enabled: false });

      return useLeaveCircleMutation(CIRCLE_ID);
    },
    { wrapper },
  );

  await act(async () => {
    await result.current.mutateAsync();
  });

  await waitFor(() =>
    expect(queryClient.getQueryState(circleKeys.hasAny())?.isInvalidated).toBe(
      true,
    ),
  );
  expect(
    queryClient.getQueryState(circleKeys.recommendations(4))?.isInvalidated,
  ).toBe(true);
});

test('leaving refetches a watched has-any probe so the join prompt can appear', async () => {
  const { wrapper, queryClient, invalidateSpy } = setup();

  // A fresh `true`, as the Feed tab would hold while staying mounted.
  queryClient.setQueryData(circleKeys.hasAny(), true);

  const { result } = renderHook(
    () => ({
      hasCircles: useHasCirclesQuery({ enabled: true }),
      leave: useLeaveCircleMutation(CIRCLE_ID),
    }),
    { wrapper },
  );

  expect(result.current.hasCircles.data).toBe(true);

  await act(async () => {
    await result.current.leave.mutateAsync();
  });

  await waitFor(() => expect(result.current.hasCircles.data).toBe(false));
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: circleKeys.hasAny(),
  });
});

test.each<[string, () => () => Promise<unknown>]>([
  [
    'a join request decision',
    () => {
      const mutation = useJoinRequestDecisionMutation(CIRCLE_ID);

      return () =>
        mutation.mutateAsync({ requestId: REQUEST_ID, decision: 'approve' });
    },
  ],
  [
    'a member action',
    () => {
      const mutation = useCircleMemberActionMutation(CIRCLE_ID);

      return () => mutation.mutateAsync({ userId: USER_ID, action: 'remove' });
    },
  ],
])('%s refetches the circle and its join requests', async (_label, hook) => {
  const { wrapper, invalidateSpy } = setup();
  const { result } = renderHook(hook, { wrapper });

  await act(async () => {
    await result.current();
  });

  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: circleKeys.detail(CIRCLE_ID),
  });
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: circleKeys.joinRequests(CIRCLE_ID),
  });
  expect(invalidateSpy).toHaveBeenCalledWith(staleCircles);
});

test('a failed member action does not invalidate', async () => {
  const { wrapper, invalidateSpy } = setup();
  const { result } = renderHook(
    () => useCircleMemberActionMutation(CIRCLE_ID),
    { wrapper },
  );

  await act(async () => {
    await result.current
      .mutateAsync({ userId: USER_ID, action: 'make-admin' })
      .catch(() => {});
  });

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(invalidateSpy).not.toHaveBeenCalled();
});
