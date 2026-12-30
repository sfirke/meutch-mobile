import { QueryObserver, type QueryKey } from '@tanstack/react-query';

import { feedKeys, messageKeys, requestKeys } from '../../lib/queryKeys';
import type { RequestDetailResponse, RequestSummary } from '../../lib/requests';
import { createTestQueryClient } from '../../test-utils/renderWithProviders';
import {
  markMessagesStale,
  markRequestListsStale,
  removeRequestDetail,
  writeRequestDetail,
} from '../requestCacheUpdates';

const REQUEST_ID = 'a1111111-1111-4111-8111-111111111111';
const OTHER_REQUEST_ID = 'c3333333-3333-4333-8333-333333333333';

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
    expires_at: '2026-06-03T00:00:00Z',
    fulfilled_at: null,
    created_at: '2026-05-20T00:00:00Z',
    user,
    distance: null,
    ...overrides,
  };
}

const conversations: RequestDetailResponse['conversations'] = [
  {
    other_user: {
      id: 'd4444444-4444-4444-8444-444444444444',
      first_name: 'Sam',
      last_name: 'Sample',
      full_name: 'Sam Sample',
      profile_image_url: null,
      profile_viewable: true,
    },
    latest_message: {
      id: 'e5555555-5555-4555-8555-555555555555',
      body: 'I have one you can borrow.',
      timestamp: '2026-05-21T10:00:00Z',
      is_read: false,
    },
  },
];

function setup() {
  const queryClient = createTestQueryClient();

  // Kept and fresh, so seeded entries are neither dropped (gcTime: 0 in the
  // test client) nor refetched on their own.
  for (const key of [requestKeys.all, feedKeys.all, messageKeys.all]) {
    queryClient.setQueryDefaults(key, {
      gcTime: Infinity,
      staleTime: Infinity,
    });
  }

  const unsubscribes: (() => void)[] = [];

  // Seeds a query and observes it like a mounted screen would.
  function seed(queryKey: QueryKey, data: unknown = { refetched: false }) {
    const queryFn = jest.fn(async () => ({ refetched: true }));

    queryClient.setQueryData(queryKey, data);

    const observer = new QueryObserver(queryClient, { queryKey, queryFn });

    unsubscribes.push(observer.subscribe(() => {}));

    return queryFn;
  }

  return {
    queryClient,
    seed,
    cleanup: () => unsubscribes.forEach((unsubscribe) => unsubscribe()),
  };
}

describe('markRequestListsStale', () => {
  test('marks request and feed entries stale without refetching', async () => {
    const { queryClient, seed, cleanup } = setup();
    const keys = [
      requestKeys.mine({ status: 'active' }),
      requestKeys.mine({ status: 'fulfilled' }),
      requestKeys.detail(REQUEST_ID),
      feedKeys.list(),
    ];
    const fetches = keys.map((key) => seed(key));

    await markRequestListsStale(queryClient);

    for (const [index, key] of keys.entries()) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
      expect(fetches[index]).not.toHaveBeenCalled();
    }

    cleanup();
  });

  test('leaves the excepted key alone', async () => {
    const { queryClient, seed, cleanup } = setup();
    const detailKey = requestKeys.detail(REQUEST_ID);
    const otherKey = requestKeys.detail(OTHER_REQUEST_ID);

    seed(detailKey);
    seed(otherKey);

    await markRequestListsStale(queryClient, detailKey);

    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(otherKey)?.isInvalidated).toBe(true);

    cleanup();
  });

  test('does not touch messages', async () => {
    const { queryClient, seed, cleanup } = setup();
    const inboxKey = messageKeys.inbox({ status: 'inbox' });

    seed(inboxKey);

    await markRequestListsStale(queryClient);

    expect(queryClient.getQueryState(inboxKey)?.isInvalidated).toBe(false);

    cleanup();
  });
});

describe('writeRequestDetail', () => {
  test('replaces the cached request and keeps the conversations', async () => {
    const { queryClient, seed, cleanup } = setup();
    const detailKey = requestKeys.detail(REQUEST_ID);
    const fetchDetail = seed(detailKey, {
      request: buildRequest(),
      conversations,
    });
    const updated = buildRequest({ title: 'Looking for a tall ladder' });

    writeRequestDetail(queryClient, updated);
    await markRequestListsStale(queryClient, detailKey);

    expect(queryClient.getQueryData(detailKey)).toEqual({
      request: updated,
      conversations,
    });
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(false);
    expect(fetchDetail).not.toHaveBeenCalled();

    cleanup();
  });

  test('marks an entry without data stale and leaves it empty', async () => {
    const { queryClient, cleanup } = setup();
    const detailKey = requestKeys.detail(REQUEST_ID);
    // An entry that exists without data, e.g. a detail whose fetch failed.
    queryClient.getQueryCache().build(queryClient, { queryKey: detailKey });

    writeRequestDetail(queryClient, buildRequest());
    await Promise.resolve();

    expect(queryClient.getQueryData(detailKey)).toBeUndefined();
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);

    cleanup();
  });

  test('creates no entry when nothing is cached', () => {
    const { queryClient, cleanup } = setup();
    const detailKey = requestKeys.detail(REQUEST_ID);

    writeRequestDetail(queryClient, buildRequest());

    expect(queryClient.getQueryState(detailKey)).toBeUndefined();

    cleanup();
  });

  test('leaves other request details alone', () => {
    const { queryClient, seed, cleanup } = setup();
    const otherKey = requestKeys.detail(OTHER_REQUEST_ID);

    seed(otherKey);

    writeRequestDetail(queryClient, buildRequest());

    expect(queryClient.getQueryState(otherKey)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryData(otherKey)).toEqual({ refetched: false });

    cleanup();
  });
});

describe('removeRequestDetail', () => {
  test('drops only that request detail', () => {
    const { queryClient } = setup();
    const detailKey = requestKeys.detail(REQUEST_ID);
    const otherKey = requestKeys.detail(OTHER_REQUEST_ID);

    queryClient.setQueryData(detailKey, {
      request: buildRequest(),
      conversations,
    });
    queryClient.setQueryData(otherKey, { refetched: false });

    removeRequestDetail(queryClient, REQUEST_ID);

    expect(queryClient.getQueryState(detailKey)).toBeUndefined();
    expect(queryClient.getQueryData(otherKey)).toEqual({ refetched: false });
  });
});

describe('markMessagesStale', () => {
  test('marks message entries stale without refetching', async () => {
    const { queryClient, seed, cleanup } = setup();
    const keys = [
      messageKeys.inbox({ status: 'inbox' }),
      messageKeys.thread('f6666666-6666-4666-8666-666666666666'),
      messageKeys.unreadCount(),
    ];
    const fetches = keys.map((key) => seed(key));
    const requestKey = requestKeys.mine({ status: 'active' });

    seed(requestKey);

    await markMessagesStale(queryClient);

    for (const [index, key] of keys.entries()) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
      expect(fetches[index]).not.toHaveBeenCalled();
    }
    expect(queryClient.getQueryState(requestKey)?.isInvalidated).toBe(false);

    cleanup();
  });
});
