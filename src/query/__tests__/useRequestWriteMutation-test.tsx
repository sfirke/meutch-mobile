import {
  QueryClientProvider,
  QueryObserver,
  type QueryKey,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { isApiError } from '../../lib/api';
import { feedKeys, requestKeys } from '../../lib/queryKeys';
import type {
  RequestDetailResponse,
  RequestSummary,
  RequestWriteInput,
} from '../../lib/requests';
import {
  createTestQueryClient,
  jsonResponse,
  mockApiFetch,
  mockSession,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { useRequestWriteMutation } from '../useRequestWriteMutation';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const REQUEST_ID = 'a1111111-1111-4111-8111-111111111111';
const DETAIL_KEY = requestKeys.detail(REQUEST_ID);
const MINE_KEY = requestKeys.mine({ status: 'active' });
const FEED_KEY = feedKeys.list();

const user = {
  id: 'b2222222-2222-4222-8222-222222222222',
  first_name: 'Ada',
  last_name: 'Example',
  full_name: 'Ada Example',
  profile_image_url: null,
  profile_viewable: false,
};

function buildRequest(overrides: Partial<RequestSummary> = {}): RequestSummary {
  return {
    id: REQUEST_ID,
    title: 'Looking for a ladder',
    description: null,
    seeking: 'loan',
    visibility: 'public',
    status: 'open',
    expires_at: '2026-12-31T00:00:00Z',
    fulfilled_at: null,
    created_at: '2026-12-01T00:00:00Z',
    user,
    distance: null,
    ...overrides,
  };
}

const input: RequestWriteInput = {
  title: '  Looking for a tall ladder ',
  description: '   ',
  expires_at: '2026-12-31',
  seeking: 'either',
  visibility: 'circles',
};

const conversations: RequestDetailResponse['conversations'] = [];

let unsubscribes: (() => void)[] = [];

afterEach(() => {
  unsubscribes.forEach((unsubscribe) => unsubscribe());
  unsubscribes = [];
});

function setup(routes: Record<string, MockRoute>, id?: string) {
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
  function seed(queryKey: QueryKey, data: unknown) {
    const queryFn = jest.fn(async () => data);

    queryClient.setQueryData(queryKey, data);
    const observer = new QueryObserver(queryClient, { queryKey, queryFn });
    unsubscribes.push(observer.subscribe(() => {}));

    return queryFn;
  }

  const authenticatedApiFetch = mockApiFetch(routes);

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(() => useRequestWriteMutation(id), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

  return { queryClient, authenticatedApiFetch, result, seed };
}

test('creates with a POST of the trimmed payload', async () => {
  const created = buildRequest({ title: 'Looking for a tall ladder' });
  const { authenticatedApiFetch, result } = setup({
    'POST /requests': jsonResponse({ request: created }, 201),
  });

  await act(async () => {
    await result.current.mutateAsync(input);
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  const [path, init] = authenticatedApiFetch.mock.calls[0];
  expect(path).toBe('/requests');
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual({
    title: 'Looking for a tall ladder',
    description: null,
    expires_at: '2026-12-31',
    seeking: 'either',
    visibility: 'circles',
  });
  expect(result.current.data).toEqual(created);
});

test('updates with a PATCH when given an id', async () => {
  const updated = buildRequest({ title: 'Looking for a tall ladder' });
  const { authenticatedApiFetch, result } = setup(
    { [`PATCH /requests/${REQUEST_ID}`]: { request: updated } },
    REQUEST_ID,
  );

  await act(async () => {
    await result.current.mutateAsync(input);
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  const [path, init] = authenticatedApiFetch.mock.calls[0];
  expect(path).toBe(`/requests/${REQUEST_ID}`);
  expect(init?.method).toBe('PATCH');
  expect(result.current.data).toEqual(updated);
});

test('merges the result into the fresh detail and marks lists stale', async () => {
  const updated = buildRequest({ title: 'Looking for a tall ladder' });
  const { queryClient, result, seed } = setup(
    { [`PATCH /requests/${REQUEST_ID}`]: { request: updated } },
    REQUEST_ID,
  );
  const fetchDetail = seed(DETAIL_KEY, {
    request: buildRequest(),
    conversations,
  });
  const fetchMine = seed(MINE_KEY, { requests: [] });
  const fetchFeed = seed(FEED_KEY, { items: [] });

  await act(async () => {
    await result.current.mutateAsync(input);
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(queryClient.getQueryData(DETAIL_KEY)).toEqual({
    request: updated,
    conversations,
  });
  expect(queryClient.getQueryState(DETAIL_KEY)?.isInvalidated).toBe(false);
  expect(queryClient.getQueryState(MINE_KEY)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(FEED_KEY)?.isInvalidated).toBe(true);
  expect(fetchDetail).not.toHaveBeenCalled();
  expect(fetchMine).not.toHaveBeenCalled();
  expect(fetchFeed).not.toHaveBeenCalled();
});

test('does not retry a 500', async () => {
  const { queryClient, authenticatedApiFetch, result } = setup({
    'POST /requests': jsonResponse(
      { error: { code: 'SERVER', message: 'Boom.' } },
      500,
    ),
  });
  queryClient.setQueryData(MINE_KEY, { requests: [] });

  const error = await act(async () =>
    result.current.mutateAsync(input).catch((caught: unknown) => caught),
  );

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(isApiError(error) && error.status).toBe(500);
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  expect(queryClient.getQueryState(MINE_KEY)?.isInvalidated).toBe(false);
});
