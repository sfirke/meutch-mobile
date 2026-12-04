import { QueryObserver, type QueryKey } from '@tanstack/react-query';

import { feedKeys, itemKeys, messageKeys } from '../../lib/queryKeys';
import { createTestQueryClient } from '../../test-utils/renderWithProviders';
import { invalidateGiveawayCaches } from '../giveawayCacheUpdates';

const ITEM_ID = 'b2222222-2222-4222-8222-222222222222';
const OTHER_ITEM_ID = 'e5555555-5555-4555-8555-555555555555';

function setup() {
  const queryClient = createTestQueryClient();

  // Kept and fresh, so seeded entries are neither dropped (gcTime: 0 in the
  // test client) nor refetched on their own.
  for (const key of [itemKeys.all, feedKeys.all, messageKeys.all]) {
    queryClient.setQueryDefaults(key, {
      gcTime: Infinity,
      staleTime: Infinity,
    });
  }

  const unsubscribes: (() => void)[] = [];

  // Seeds a query and, when `mounted`, observes it like a screen would.
  function seed(queryKey: QueryKey, mounted: boolean) {
    const queryFn = jest.fn(async () => ({ refetched: true }));

    queryClient.setQueryData(queryKey, { refetched: false });

    if (mounted) {
      const observer = new QueryObserver(queryClient, { queryKey, queryFn });

      unsubscribes.push(observer.subscribe(() => {}));
    }

    return queryFn;
  }

  const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

  // The helper is fire-and-forget; settle every invalidation it started.
  async function run() {
    invalidateGiveawayCaches(queryClient, ITEM_ID);
    await Promise.all(invalidateSpy.mock.results.map((call) => call.value));
  }

  return {
    queryClient,
    invalidateSpy,
    seed,
    run,
    cleanup: () => unsubscribes.forEach((unsubscribe) => unsubscribe()),
  };
}

test('invalidates each key with the chosen refetchType', async () => {
  const { invalidateSpy, run, cleanup } = setup();

  await run();

  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: itemKeys.detail(ITEM_ID),
  });
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: itemKeys.giveawayInterests(ITEM_ID),
  });
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: itemKeys.all,
    predicate: expect.any(Function),
    refetchType: 'none',
  });
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: feedKeys.all,
    refetchType: 'none',
  });
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: messageKeys.all,
    refetchType: 'none',
  });
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: [...messageKeys.all, 'thread'],
  });

  cleanup();
});

test('refetches the mounted item detail and interest list exactly once', async () => {
  const { queryClient, seed, run, cleanup } = setup();
  const fetchItem = seed(itemKeys.detail(ITEM_ID), true);
  const fetchInterests = seed(itemKeys.giveawayInterests(ITEM_ID), true);

  await run();

  expect(fetchItem).toHaveBeenCalledTimes(1);
  expect(fetchInterests).toHaveBeenCalledTimes(1);
  expect(queryClient.getQueryData(itemKeys.detail(ITEM_ID))).toEqual({
    refetched: true,
  });
  expect(queryClient.getQueryData(itemKeys.giveawayInterests(ITEM_ID))).toEqual(
    { refetched: true },
  );

  cleanup();
});

test('an unmounted interest list is marked stale and left for its next mount', async () => {
  const { queryClient, seed, run, cleanup } = setup();
  const fetchInterests = seed(itemKeys.giveawayInterests(ITEM_ID), false);

  await run();

  expect(
    queryClient.getQueryState(itemKeys.giveawayInterests(ITEM_ID))
      ?.isInvalidated,
  ).toBe(true);
  expect(fetchInterests).not.toHaveBeenCalled();

  cleanup();
});

test('marks mounted lists, feed, and inbox stale without refetching', async () => {
  const { queryClient, seed, run, cleanup } = setup();
  const keys = [
    itemKeys.list(),
    itemKeys.mine({ kind: 'lending' }),
    itemKeys.detail(OTHER_ITEM_ID),
    feedKeys.list(),
    messageKeys.inbox({ status: 'inbox' }),
  ];
  const fetches = keys.map((key) => seed(key, true));

  await run();

  for (const [index, key] of keys.entries()) {
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    expect(fetches[index]).not.toHaveBeenCalled();
  }

  cleanup();
});

test('refetches a mounted thread and marks an unmounted one stale', async () => {
  const { queryClient, seed, run, cleanup } = setup();
  const fetchMounted = seed(messageKeys.thread('m1'), true);
  const fetchUnmounted = seed(messageKeys.thread('m2'), false);

  await run();

  expect(fetchMounted).toHaveBeenCalledTimes(1);
  expect(fetchUnmounted).not.toHaveBeenCalled();
  expect(
    queryClient.getQueryState(messageKeys.thread('m2'))?.isInvalidated,
  ).toBe(true);

  cleanup();
});
