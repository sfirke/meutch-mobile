import { QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { isApiError } from '../../lib/api';
import { feedKeys, requestKeys } from '../../lib/queryKeys';
import {
  createTestQueryClient,
  jsonResponse,
  mockApiFetch,
  mockSession,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { useDeleteRequestMutation } from '../useDeleteRequestMutation';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const REQUEST_ID = 'a1111111-1111-4111-8111-111111111111';
const OTHER_ID = 'c3333333-3333-4333-8333-333333333333';
const DETAIL_KEY = requestKeys.detail(REQUEST_ID);
const OTHER_DETAIL_KEY = requestKeys.detail(OTHER_ID);
const MINE_KEY = requestKeys.mine({ status: 'active' });
const FEED_KEY = feedKeys.list();

function setup(routes: Record<string, MockRoute>) {
  const queryClient = createTestQueryClient();

  // Mutations would retry by default here, so `retry: 0` is what stops them.
  queryClient.setDefaultOptions({
    ...queryClient.getDefaultOptions(),
    mutations: { retry: 3, retryDelay: 0, gcTime: 0 },
  });
  for (const key of [requestKeys.all, feedKeys.all]) {
    queryClient.setQueryDefaults(key, {
      gcTime: Infinity,
      staleTime: Infinity,
    });
  }
  queryClient.setQueryData(DETAIL_KEY, { old: true });
  queryClient.setQueryData(OTHER_DETAIL_KEY, { other: true });
  queryClient.setQueryData(MINE_KEY, { requests: [] });
  queryClient.setQueryData(FEED_KEY, { items: [] });

  const authenticatedApiFetch = mockApiFetch(routes);

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(() => useDeleteRequestMutation(REQUEST_ID), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

  return { queryClient, authenticatedApiFetch, result };
}

const DELETED = { request: { id: REQUEST_ID, status: 'deleted' } };

test('deletes the request, removes its detail, and marks lists stale', async () => {
  const { queryClient, authenticatedApiFetch, result } = setup({
    [`DELETE /requests/${REQUEST_ID}`]: DELETED,
  });

  await act(async () => {
    await result.current.mutateAsync();
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  const [path, init] = authenticatedApiFetch.mock.calls[0];
  expect(path).toBe(`/requests/${REQUEST_ID}`);
  expect(init?.method).toBe('DELETE');
  expect(result.current.data).toEqual({ id: REQUEST_ID, status: 'deleted' });

  expect(queryClient.getQueryState(DETAIL_KEY)).toBeUndefined();
  expect(queryClient.getQueryState(MINE_KEY)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(FEED_KEY)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryData(OTHER_DETAIL_KEY)).toEqual({ other: true });
});

test('does not retry a 500 and keeps the cache', async () => {
  const { queryClient, authenticatedApiFetch, result } = setup({
    [`DELETE /requests/${REQUEST_ID}`]: jsonResponse(
      { error: { code: 'SERVER', message: 'Boom.' } },
      500,
    ),
  });

  const error = await act(async () =>
    result.current.mutateAsync().catch((caught: unknown) => caught),
  );

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(isApiError(error) && error.status).toBe(500);
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  expect(queryClient.getQueryData(DETAIL_KEY)).toEqual({ old: true });
  expect(queryClient.getQueryState(MINE_KEY)?.isInvalidated).toBe(false);
});

test.each([
  [404, 'NOT_FOUND', 'Request not found.'],
  [409, 'CONFLICT', 'This request has already been removed.'],
])(
  'a %i refetches the open detail and marks lists stale',
  async (status, code, message) => {
    const { queryClient, authenticatedApiFetch, result } = setup({
      [`DELETE /requests/${REQUEST_ID}`]: jsonResponse(
        { error: { code, message } },
        status,
      ),
    });
    // Observed like the mounted detail screen.
    const detailFetch = jest.fn(async () => ({ refetched: true }));
    const unsubscribe = new QueryObserver(queryClient, {
      queryKey: DETAIL_KEY,
      queryFn: detailFetch,
    }).subscribe(() => {});

    const error = await act(async () =>
      result.current.mutateAsync().catch((caught: unknown) => caught),
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(isApiError(error) && error.message).toBe(message);
    await waitFor(() => expect(detailFetch).toHaveBeenCalledTimes(1));
    expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryState(MINE_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(FEED_KEY)?.isInvalidated).toBe(true);
    unsubscribe();
  },
);
