import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import {
  createTestQueryClient,
  mockApiFetch,
  mockSession,
} from '../../test-utils/renderWithProviders';
import { useGiveawayInterestsQuery } from '../useGiveawayInterestsQuery';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const ITEM_ID = '11111111-1111-4111-8111-111111111111';

const payload = {
  item: {
    id: ITEM_ID,
    claim_status: 'unclaimed',
    claimed_by: null,
    interested_count: 1,
  },
  actions: {
    select_recipient: true,
    change_recipient: false,
    release_to_all: false,
    confirm_handoff: false,
  },
  interests: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      status: 'active',
      created_at: '2026-05-30T12:00:00+00:00',
      message: 'Still available?',
      user: {
        id: '44444444-4444-4444-8444-444444444444',
        first_name: 'Ben',
        last_name: 'Example',
        full_name: 'Ben Example',
        profile_image_url: null,
        profile_viewable: true,
      },
      conversation_message_id: null,
      unread_count: 0,
      message_count: 0,
    },
  ],
};

function render(enabled?: boolean) {
  const queryClient = createTestQueryClient();
  const authenticatedApiFetch = mockApiFetch({
    [`GET /items/${ITEM_ID}/giveaway-interests`]: payload,
  });

  mockSession({ authenticatedApiFetch });

  const rendered = renderHook(
    () => useGiveawayInterestsQuery(ITEM_ID, { enabled }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    },
  );

  return { ...rendered, authenticatedApiFetch };
}

test('fetches the interest list for the item', async () => {
  const { result, authenticatedApiFetch } = render();

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(authenticatedApiFetch).toHaveBeenCalledWith(
    `/items/${ITEM_ID}/giveaway-interests`,
    expect.objectContaining({ signal: expect.anything() }),
  );
  expect(result.current.data?.actions.select_recipient).toBe(true);
  expect(result.current.data?.interests[0].user.full_name).toBe('Ben Example');
});

test('does not fetch when enabled is false', () => {
  const { result, authenticatedApiFetch } = render(false);

  expect(result.current.fetchStatus).toBe('idle');
  expect(authenticatedApiFetch).not.toHaveBeenCalled();
});
