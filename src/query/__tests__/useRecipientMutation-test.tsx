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
import { itemKeys } from '../../lib/queryKeys';
import { invalidateGiveawayCaches } from '../giveawayCacheUpdates';
import type { RecipientMutationVariables } from '../useRecipientMutation';
import { useRecipientMutation } from '../useRecipientMutation';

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

function renderRecipientHook(
  authenticatedApiFetch: ReturnType<typeof mockApiFetch>,
) {
  const queryClient = createTestQueryClient();

  mockSession({ authenticatedApiFetch });

  const rendered = renderHook(() => useRecipientMutation(ITEM_ID), {
    wrapper: createWrapper(queryClient),
  });

  return { ...rendered, queryClient };
}

const responseBody = {
  item: buildItem('pending_pickup'),
  selected_interest: {
    id: '22222222-2222-4222-8222-222222222222',
    status: 'selected',
    created_at: '2026-05-30T12:00:00+00:00',
    message: null,
    user: ben,
  },
};

test.each([
  ['select', 'select'],
  ['change', 'change'],
] as [RecipientMutationVariables['mode'], string][])(
  '%s mode posts to recipient/%s and refreshes the caches',
  async (mode, step) => {
    const authenticatedApiFetch = mockApiFetch({
      [`POST /items/${ITEM_ID}/recipient/${step}`]: responseBody,
    });
    const { result, queryClient } = renderRecipientHook(authenticatedApiFetch);

    await act(async () => {
      await result.current.mutateAsync({
        mode,
        selection: { method: 'manual', userId: ben.id },
      });
    });

    expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = authenticatedApiFetch.mock.calls[0];
    expect(path).toBe(`/items/${ITEM_ID}/recipient/${step}`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      selection_method: 'manual',
      user_id: ben.id,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.selected_interest.user.full_name).toBe(
      'Ben Example',
    );
    expect(invalidateGiveawayCaches).toHaveBeenCalledWith(queryClient, ITEM_ID);
  },
);

test('a 409 exposes the ApiError and refreshes the caches', async () => {
  const authenticatedApiFetch = mockApiFetch({
    [`POST /items/${ITEM_ID}/recipient/select`]: jsonResponse(
      { error: { code: 'CONFLICT', message: 'No active interests.' } },
      409,
    ),
  });
  const { result, queryClient } = renderRecipientHook(authenticatedApiFetch);

  await act(async () => {
    await result.current
      .mutateAsync({ mode: 'select', selection: { method: 'first' } })
      .catch(() => {});
  });

  await waitFor(() => expect(result.current.isError).toBe(true));
  const { error } = result.current;
  expect(isApiError(error) && error.status).toBe(409);
  expect(invalidateGiveawayCaches).toHaveBeenCalledWith(queryClient, ITEM_ID);
});

test.each([
  [
    'a 500',
    () => jsonResponse({ error: { code: 'SERVER', message: 'Boom.' } }, 500),
  ],
  ['a network error', () => Promise.reject(new Error('offline'))],
])('%s does not refresh the caches', async (_label, respond) => {
  const authenticatedApiFetch = mockApiFetch({
    [`POST /items/${ITEM_ID}/recipient/select`]: respond as () => Response,
  });
  const { result } = renderRecipientHook(authenticatedApiFetch);

  await act(async () => {
    await result.current
      .mutateAsync({ mode: 'select', selection: { method: 'first' } })
      .catch(() => {});
  });

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(invalidateGiveawayCaches).not.toHaveBeenCalled();
});

test('writes the response item into the cached detail and keeps the viewer', async () => {
  const authenticatedApiFetch = mockApiFetch({
    [`POST /items/${ITEM_ID}/recipient/select`]: responseBody,
  });
  const { result, queryClient } = renderRecipientHook(authenticatedApiFetch);
  const viewer = { is_owner: true };

  // The test client has gcTime 0, which would drop the unobserved entry.
  queryClient.setQueryDefaults(itemKeys.all, { gcTime: Infinity });
  queryClient.setQueryData(itemKeys.detail(ITEM_ID), {
    item: buildItem('unclaimed'),
    viewer,
  });
  await act(async () => {
    await result.current.mutateAsync({
      mode: 'select',
      selection: { method: 'first' },
    });
  });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  const cached = queryClient.getQueryData<{
    item: { claim_status: string };
    viewer: unknown;
  }>(itemKeys.detail(ITEM_ID));
  expect(cached?.item.claim_status).toBe('pending_pickup');
  expect(cached?.viewer).toBe(viewer);
});
