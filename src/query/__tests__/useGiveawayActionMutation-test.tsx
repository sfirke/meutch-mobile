import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { isApiError } from '../../lib/api';
import {
  createTestQueryClient,
  jsonResponse,
  mockApiFetch,
  mockSession,
} from '../../test-utils/renderWithProviders';
import { invalidateGiveawayCaches } from '../giveawayCacheUpdates';
import type { GiveawayAction } from '../../lib/giveaways';
import { useGiveawayActionMutation } from '../useGiveawayActionMutation';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('../giveawayCacheUpdates', () => ({
  invalidateGiveawayCaches: jest.fn(),
}));

const ITEM_ID = '11111111-1111-4111-8111-111111111111';

const ana = {
  id: '44444444-4444-4444-8444-444444444444',
  first_name: 'Ana',
  last_name: 'Example',
  full_name: 'Ana Example',
  profile_image_url: null,
  profile_viewable: true,
};

const ben = {
  ...ana,
  id: '55555555-5555-4555-8555-555555555555',
  first_name: 'Ben',
  full_name: 'Ben Example',
};

function buildItem(claimStatus: string) {
  return {
    id: ITEM_ID,
    name: 'Fake Bookshelf',
    description: null,
    available: true,
    is_giveaway: true,
    giveaway_visibility: 'default',
    claim_status: claimStatus,
    created_at: '2026-05-30T12:00:00+00:00',
    image_url: null,
    owner: ana,
    category: { id: '66666666-6666-4666-8666-666666666666', name: 'Furniture' },
    tags: [],
    images: [],
    claimed_by: ben,
    current_loan: null,
    viewer_interest_status: null,
    interested_count: 2,
  };
}

function createWrapper(client: ReturnType<typeof createTestQueryClient>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

beforeEach(() => {
  jest.mocked(invalidateGiveawayCaches).mockClear();
});

function renderActionHook(
  authenticatedApiFetch: ReturnType<typeof mockApiFetch>,
) {
  const queryClient = createTestQueryClient();

  mockSession({ authenticatedApiFetch });

  const rendered = renderHook(() => useGiveawayActionMutation(ITEM_ID), {
    wrapper: createWrapper(queryClient),
  });

  return { ...rendered, queryClient };
}

test.each([
  'release-to-all',
  'confirm-handoff',
  'mark-given-away',
] as GiveawayAction[])(
  '%s posts with no body and refreshes the caches',
  async (action) => {
    const authenticatedApiFetch = mockApiFetch({
      [`POST /items/${ITEM_ID}/${action}`]: { item: buildItem('unclaimed') },
    });
    const { result, queryClient } = renderActionHook(authenticatedApiFetch);

    await act(async () => {
      await result.current.mutateAsync(action);
    });

    expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = authenticatedApiFetch.mock.calls[0];
    expect(path).toBe(`/items/${ITEM_ID}/${action}`);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.item.id).toBe(ITEM_ID);
    expect(invalidateGiveawayCaches).toHaveBeenCalledWith(queryClient, ITEM_ID);
  },
);

test('a 409 exposes the ApiError and skips the cache update', async () => {
  const authenticatedApiFetch = mockApiFetch({
    [`POST /items/${ITEM_ID}/confirm-handoff`]: jsonResponse(
      { error: { code: 'CONFLICT', message: 'Nothing to confirm.' } },
      409,
    ),
  });
  const { result } = renderActionHook(authenticatedApiFetch);

  await act(async () => {
    await result.current.mutateAsync('confirm-handoff').catch(() => {});
  });

  await waitFor(() => expect(result.current.isError).toBe(true));
  const { error } = result.current;
  expect(isApiError(error) && error.status).toBe(409);
  expect(invalidateGiveawayCaches).not.toHaveBeenCalled();
});
