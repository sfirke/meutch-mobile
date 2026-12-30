import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { isApiError } from '../../lib/api';
import { shouldRetryQuery } from '../QueryProvider';
import {
  createTestQueryClient,
  jsonResponse,
  mockApiFetch,
  mockSession,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { useRespondDraftQuery } from '../useRespondDraftQuery';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const REQUEST_ID = 'a1111111-1111-4111-8111-111111111111';
const ITEM_ID = 'f6666666-6666-4666-8666-666666666666';
const DRAFT_PATH = `/requests/${REQUEST_ID}/respond/${ITEM_ID}`;

const draft = {
  suggested_body: 'I have a ladder you could borrow.',
  seeking_mismatch: null,
  visibility_gap: 'Only your circles can see this item.',
};

function setup(
  routes: Record<string, MockRoute>,
  requestId = REQUEST_ID,
  itemId = ITEM_ID,
) {
  const queryClient = createTestQueryClient();

  // The app's retry policy, with no delay, so the 4xx case is meaningful.
  queryClient.setDefaultOptions({
    ...queryClient.getDefaultOptions(),
    queries: { retry: shouldRetryQuery, retryDelay: 0, gcTime: 0 },
  });

  const authenticatedApiFetch = mockApiFetch(routes);

  mockSession({ authenticatedApiFetch });

  const { result } = renderHook(() => useRespondDraftQuery(requestId, itemId), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

  return { authenticatedApiFetch, result };
}

test('fetches the draft for the request and item', async () => {
  const { authenticatedApiFetch, result } = setup({ [DRAFT_PATH]: draft });

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toEqual(draft);
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  expect(authenticatedApiFetch.mock.calls[0][0]).toBe(DRAFT_PATH);
});

test('does not retry a 4xx', async () => {
  const { authenticatedApiFetch, result } = setup({
    [DRAFT_PATH]: jsonResponse(
      { error: { code: 'CONFLICT', message: 'This request is closed.' } },
      409,
    ),
  });

  await waitFor(() => expect(result.current.isError).toBe(true));
  const { error } = result.current;
  expect(isApiError(error) && error.status).toBe(409);
  expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
});

test.each([
  ['request', '', ITEM_ID],
  ['item', REQUEST_ID, ''],
])('stays idle with an empty %s id', async (_label, requestId, itemId) => {
  const { authenticatedApiFetch, result } = setup(
    { [DRAFT_PATH]: draft },
    requestId,
    itemId,
  );

  await waitFor(() => expect(result.current.fetchStatus).toBe('idle'));
  expect(result.current.isPending).toBe(true);
  expect(authenticatedApiFetch).not.toHaveBeenCalled();
});
