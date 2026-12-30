import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { circleKeys } from '../../lib/queryKeys';
import {
  createTestQueryClient,
  jsonResponse,
  mockApiFetch,
  mockSession,
} from '../../test-utils/renderWithProviders';
import { useCircleRecommendationsQuery } from '../useCircleRecommendationsQuery';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const CIRCLE_A = 'a1111111-1111-4111-8111-111111111111';
const CIRCLE_B = 'b2222222-2222-4222-8222-222222222222';

function createCircle(id: string, overrides?: Record<string, unknown>) {
  return {
    id,
    name: 'Oak Street Tools',
    description: null,
    circle_type: 'open',
    is_regional: false,
    regional_radius_miles: null,
    created_at: '2026-01-10T12:00:00+00:00',
    image_url: null,
    requires_join_approval: false,
    member_count: 3,
    is_member: false,
    is_admin: false,
    has_pending_join_request: false,
    pending_join_request_count: 0,
    distance: null,
    ...overrides,
  };
}

function createWrapper(client: ReturnType<typeof createTestQueryClient>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

test('fetches recommendations with the limit and caches them by limit', async () => {
  const queryClient = createTestQueryClient();
  const authenticatedApiFetch = mockApiFetch({
    'GET /circles/recommendations?limit=2': {
      recommendations: [
        {
          circle: createCircle(CIRCLE_A, { is_regional: true }),
          join_label: 'Join circle',
          activity_text: '2 items shared this week',
        },
        {
          circle: createCircle(CIRCLE_B, {
            circle_type: 'closed',
            requires_join_approval: true,
          }),
          join_label: 'Request to join',
          activity_text: null,
        },
      ],
    },
  });

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(() => useCircleRecommendationsQuery(2), {
    wrapper: createWrapper(queryClient),
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));

  expect(authenticatedApiFetch).toHaveBeenCalledWith(
    '/circles/recommendations?limit=2',
    expect.objectContaining({ signal: expect.anything() }),
  );
  expect(result.current.data?.map((entry) => entry.circle.id)).toEqual([
    CIRCLE_A,
    CIRCLE_B,
  ]);
  expect(result.current.data?.[1]).toEqual(
    expect.objectContaining({
      join_label: 'Request to join',
      activity_text: null,
    }),
  );
  expect(queryClient.getQueryData(circleKeys.recommendations(2))).toBe(
    result.current.data,
  );
});

test('uses the default limit when none is given', async () => {
  const queryClient = createTestQueryClient();
  const authenticatedApiFetch = mockApiFetch({
    'GET /circles/recommendations?limit=4': { recommendations: [] },
  });

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(() => useCircleRecommendationsQuery(), {
    wrapper: createWrapper(queryClient),
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toEqual([]);
});

test('does not fetch while disabled', async () => {
  const queryClient = createTestQueryClient();
  const authenticatedApiFetch = mockApiFetch({});

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(
    () => useCircleRecommendationsQuery(4, { enabled: false }),
    { wrapper: createWrapper(queryClient) },
  );

  await waitFor(() => expect(result.current.fetchStatus).toBe('idle'));
  expect(result.current.isPending).toBe(true);
  expect(authenticatedApiFetch).not.toHaveBeenCalled();
});

test('exposes a malformed payload as an error', async () => {
  const queryClient = createTestQueryClient();
  const authenticatedApiFetch = mockApiFetch({
    'GET /circles/recommendations?limit=4': jsonResponse({ circles: [] }),
  });

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(() => useCircleRecommendationsQuery(4), {
    wrapper: createWrapper(queryClient),
  });

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect((result.current.error as Error).message).toBe(
    'Invalid circle recommendations payload.',
  );
});
