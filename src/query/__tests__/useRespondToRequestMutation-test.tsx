import { QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { isApiError, RequestTimeoutError } from '../../lib/api';
import { messageKeys, requestKeys } from '../../lib/queryKeys';
import {
  createTestQueryClient,
  jsonResponse,
  mockApiFetch,
  mockSession,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { useRespondToRequestMutation } from '../useRespondToRequestMutation';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const REQUEST_ID = 'a1111111-1111-4111-8111-111111111111';
const ITEM_ID = 'f6666666-6666-4666-8666-666666666666';
const RESPOND_PATH = `/requests/${REQUEST_ID}/respond/${ITEM_ID}`;
const DETAIL_KEY = requestKeys.detail(REQUEST_ID);
const INBOX_KEY = messageKeys.inbox({ status: 'inbox' });

const sentMessage = {
  id: 'e5555555-5555-4555-8555-555555555555',
  body: 'I have a ladder you could borrow.',
  timestamp: '2026-12-05T10:00:00+00:00',
  is_read: false,
  sender: {
    id: 'fake-user-1',
    first_name: 'Fake',
    last_name: 'Member',
    full_name: 'Fake Member',
    profile_image_url: null,
    profile_viewable: false,
  },
  recipient: {
    id: 'b2222222-2222-4222-8222-222222222222',
    first_name: 'Ada',
    last_name: 'Example',
    full_name: 'Ada Example',
    profile_image_url: null,
    profile_viewable: false,
  },
};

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
  for (const key of [requestKeys.all, messageKeys.all]) {
    queryClient.setQueryDefaults(key, {
      gcTime: Infinity,
      staleTime: Infinity,
    });
  }

  // Both observed like mounted screens, to show neither is refetched.
  const fetches = [DETAIL_KEY, INBOX_KEY].map((queryKey) => {
    const queryFn = jest.fn(async () => ({ refetched: true }));

    queryClient.setQueryData(queryKey, { refetched: false });
    unsubscribes.push(
      new QueryObserver(queryClient, { queryKey, queryFn }).subscribe(() => {}),
    );

    return queryFn;
  });

  const authenticatedApiFetch = mockApiFetch(routes);

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(
    () => useRespondToRequestMutation(REQUEST_ID, ITEM_ID),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    },
  );

  return { queryClient, authenticatedApiFetch, result, fetches };
}

test('posts the body and marks messages and the detail stale', async () => {
  const { queryClient, authenticatedApiFetch, result, fetches } = setup({
    [`POST ${RESPOND_PATH}`]: jsonResponse({ message: sentMessage }, 201),
  });

  await act(async () => {
    await result.current.mutateAsync(sentMessage.body);
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  const [path, init] = authenticatedApiFetch.mock.calls[0];
  expect(path).toBe(RESPOND_PATH);
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual({ body: sentMessage.body });
  expect(result.current.data?.id).toBe(sentMessage.id);

  expect(queryClient.getQueryState(INBOX_KEY)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(DETAIL_KEY)?.isInvalidated).toBe(true);
  for (const fetch of fetches) {
    expect(fetch).not.toHaveBeenCalled();
  }
});

test('does not retry a 500', async () => {
  const { queryClient, authenticatedApiFetch, result } = setup({
    [`POST ${RESPOND_PATH}`]: jsonResponse(
      { error: { code: 'SERVER', message: 'Boom.' } },
      500,
    ),
  });

  const error = await act(async () =>
    result.current.mutateAsync('Hello').catch((caught: unknown) => caught),
  );

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(isApiError(error) && error.status).toBe(500);
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  // A 5xx is unconfirmed: the message may have been sent.
  expect(queryClient.getQueryState(INBOX_KEY)?.isInvalidated).toBe(true);
});

test('a timeout marks messages and the detail stale without refetching', async () => {
  const { queryClient, authenticatedApiFetch, result, fetches } = setup({
    [`POST ${RESPOND_PATH}`]: () => {
      throw new RequestTimeoutError();
    },
  });

  await act(async () => {
    await result.current.mutateAsync('Hello').catch(() => undefined);
  });

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  expect(queryClient.getQueryState(INBOX_KEY)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(DETAIL_KEY)?.isInvalidated).toBe(true);
  for (const fetch of fetches) {
    expect(fetch).not.toHaveBeenCalled();
  }
});

test('a 4xx leaves messages alone', async () => {
  const { queryClient, result } = setup({
    [`POST ${RESPOND_PATH}`]: jsonResponse(
      { error: { code: 'BAD_REQUEST', message: 'Not open.' } },
      400,
    ),
  });

  await act(async () => {
    await result.current.mutateAsync('Hello').catch(() => undefined);
  });

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(queryClient.getQueryState(INBOX_KEY)?.isInvalidated).toBe(false);
  expect(queryClient.getQueryState(DETAIL_KEY)?.isInvalidated).toBe(false);
});
