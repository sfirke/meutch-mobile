import {
  QueryClientProvider,
  QueryObserver,
  type QueryKey,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { isApiError } from '../../lib/api';
import { feedKeys, requestKeys } from '../../lib/queryKeys';
import type { RequestDetailResponse, RequestSummary } from '../../lib/requests';
import {
  createTestQueryClient,
  jsonResponse,
  mockApiFetch,
  mockSession,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { useFulfillRequestMutation } from '../useFulfillRequestMutation';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const REQUEST_ID = 'a1111111-1111-4111-8111-111111111111';
const DETAIL_KEY = requestKeys.detail(REQUEST_ID);
const MINE_KEY = requestKeys.mine({ status: 'active' });
const FEED_KEY = feedKeys.list();
const FULFILLED_AT = '2026-12-05T12:00:00.000Z';

const request: RequestSummary = {
  id: REQUEST_ID,
  title: 'Looking for a ladder',
  description: null,
  seeking: 'loan',
  visibility: 'public',
  status: 'open',
  expires_at: '2026-12-31T00:00:00Z',
  fulfilled_at: null,
  created_at: '2026-12-01T00:00:00Z',
  user: {
    id: 'b2222222-2222-4222-8222-222222222222',
    first_name: 'Ada',
    last_name: 'Example',
    full_name: 'Ada Example',
    profile_image_url: null,
    profile_viewable: false,
  },
  distance: null,
};

const detail: RequestDetailResponse = { request, conversations: [] };

let unsubscribes: (() => void)[] = [];

afterEach(() => {
  unsubscribes.forEach((unsubscribe) => unsubscribe());
  unsubscribes = [];
});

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

  // Seeds a query and observes it like a mounted screen would.
  function seed(queryKey: QueryKey, data: unknown, refetched: unknown = data) {
    const queryFn = jest.fn(async () => refetched);

    queryClient.setQueryData(queryKey, data);
    const observer = new QueryObserver(queryClient, { queryKey, queryFn });
    unsubscribes.push(observer.subscribe(() => {}));

    return queryFn;
  }

  const authenticatedApiFetch = mockApiFetch(routes);

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(() => useFulfillRequestMutation(REQUEST_ID), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

  return { queryClient, authenticatedApiFetch, result, seed };
}

const FULFILLED = { request: { id: REQUEST_ID, status: 'fulfilled' } };

test('posts with no body and returns the new status', async () => {
  const { authenticatedApiFetch, result } = setup({
    [`POST /requests/${REQUEST_ID}/fulfill`]: FULFILLED,
  });

  await act(async () => {
    await result.current.mutateAsync();
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  const [path, init] = authenticatedApiFetch.mock.calls[0];
  expect(path).toBe(`/requests/${REQUEST_ID}/fulfill`);
  expect(init?.method).toBe('POST');
  expect(init?.body).toBeUndefined();
  expect(result.current.data).toEqual({ id: REQUEST_ID, status: 'fulfilled' });
});

test('patches the cached detail, refetches it, and marks lists stale', async () => {
  const { queryClient, result, seed } = setup({
    [`POST /requests/${REQUEST_ID}/fulfill`]: FULFILLED,
  });
  // The refetch never resolves, so the optimistic patch stays observable.
  const fetchDetail = jest.fn(() => new Promise<never>(() => {}));
  queryClient.setQueryData(DETAIL_KEY, detail);
  unsubscribes.push(
    new QueryObserver(queryClient, {
      queryKey: DETAIL_KEY,
      queryFn: fetchDetail,
    }).subscribe(() => {}),
  );
  const fetchMine = seed(MINE_KEY, { requests: [] });
  const fetchFeed = seed(FEED_KEY, { items: [] });

  const before = Date.now();
  await act(async () => {
    await result.current.mutateAsync();
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  const cached = queryClient.getQueryData<RequestDetailResponse>(DETAIL_KEY);
  expect(cached).toEqual({
    request: {
      ...request,
      status: 'fulfilled',
      fulfilled_at: expect.any(String),
    },
    conversations: [],
  });
  const fulfilledAt = Date.parse(cached?.request.fulfilled_at ?? '');
  expect(new Date(fulfilledAt).toISOString()).toBe(
    cached?.request.fulfilled_at,
  );
  expect(fulfilledAt).toBeGreaterThanOrEqual(before);
  expect(fulfilledAt).toBeLessThanOrEqual(Date.now());
  await waitFor(() => expect(fetchDetail).toHaveBeenCalledTimes(1));
  expect(queryClient.getQueryState(MINE_KEY)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(FEED_KEY)?.isInvalidated).toBe(true);
  expect(fetchMine).not.toHaveBeenCalled();
  expect(fetchFeed).not.toHaveBeenCalled();
});

test('creates no detail entry when none is cached', async () => {
  const { queryClient, result } = setup({
    [`POST /requests/${REQUEST_ID}/fulfill`]: FULFILLED,
  });

  await act(async () => {
    await result.current.mutateAsync();
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(queryClient.getQueryData(DETAIL_KEY)).toBeUndefined();
});

test('a 409 refetches the open detail so stale buttons go away', async () => {
  const serverCopy = {
    request: { ...request, status: 'fulfilled', fulfilled_at: FULFILLED_AT },
    conversations: [],
  };
  const { queryClient, authenticatedApiFetch, result, seed } = setup({
    [`POST /requests/${REQUEST_ID}/fulfill`]: jsonResponse(
      { error: { code: 'CONFLICT', message: 'Already found.' } },
      409,
    ),
  });
  const fetchDetail = seed(DETAIL_KEY, detail, serverCopy);

  const error = await act(async () =>
    result.current.mutateAsync().catch((caught: unknown) => caught),
  );

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(isApiError(error) && error.status).toBe(409);
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(fetchDetail).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(queryClient.getQueryData(DETAIL_KEY)).toEqual(serverCopy),
  );
});

test('does not retry or refresh on a 500', async () => {
  const { queryClient, authenticatedApiFetch, result, seed } = setup({
    [`POST /requests/${REQUEST_ID}/fulfill`]: jsonResponse(
      { error: { code: 'SERVER', message: 'Boom.' } },
      500,
    ),
  });
  const fetchDetail = seed(DETAIL_KEY, detail);

  await act(async () => {
    await result.current.mutateAsync().catch(() => {});
  });

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  expect(fetchDetail).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(DETAIL_KEY)).toEqual(detail);
});
