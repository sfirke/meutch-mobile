import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import {
  createTestQueryClient,
  mockApiFetch,
  mockSession,
} from '../../test-utils/renderWithProviders';
import { useCircleJoinRequestsQuery } from '../useCircleJoinRequestsQuery';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const CIRCLE_ID = 'c1111111-1111-4111-8111-111111111111';

function joinRequest(id: string, firstName: string) {
  return {
    id,
    message: null,
    status: 'pending',
    created_at: '2026-02-02T09:00:00+00:00',
    user: {
      id: `user-${id}`,
      first_name: firstName,
      last_name: 'Example',
      full_name: `${firstName} Example`,
      profile_image_url: null,
      profile_viewable: true,
    },
  };
}

function page(
  number: number,
  requests: ReturnType<typeof joinRequest>[],
  hasNext: boolean,
) {
  return {
    join_requests: requests,
    pagination: {
      page: number,
      per_page: 20,
      total: 3,
      pages: 2,
      has_next: hasNext,
      has_prev: number > 1,
    },
  };
}

function createWrapper(client: ReturnType<typeof createTestQueryClient>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

test('does not fetch while disabled', async () => {
  const authenticatedApiFetch = mockApiFetch({});

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(
    () => useCircleJoinRequestsQuery(CIRCLE_ID, false),
    { wrapper: createWrapper(createTestQueryClient()) },
  );

  await act(async () => {});

  expect(authenticatedApiFetch).not.toHaveBeenCalled();
  expect(result.current.joinRequests).toEqual([]);
  expect(result.current.total).toBeUndefined();
});

test('loads pages and drops a request repeated across them', async () => {
  const authenticatedApiFetch = mockApiFetch({
    [`GET /circles/${CIRCLE_ID}/join-requests`]: page(
      1,
      [joinRequest('r1', 'Ada'), joinRequest('r2', 'Ben')],
      true,
    ),
    [`GET /circles/${CIRCLE_ID}/join-requests?page=2`]: page(
      2,
      [joinRequest('r2', 'Ben'), joinRequest('r3', 'Cy')],
      false,
    ),
  });

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(
    () => useCircleJoinRequestsQuery(CIRCLE_ID, true),
    { wrapper: createWrapper(createTestQueryClient()) },
  );

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.total).toBe(3);
  expect(result.current.hasNextPage).toBe(true);

  await result.current.fetchNextPage();
  await waitFor(() => expect(result.current.joinRequests).toHaveLength(3));

  expect(result.current.joinRequests.map((request) => request.id)).toEqual([
    'r1',
    'r2',
    'r3',
  ]);
  expect(result.current.hasNextPage).toBe(false);
});
