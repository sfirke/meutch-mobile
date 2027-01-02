import { screen, waitFor } from '@testing-library/react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';

import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  jsonResponse,
  mockSession,
  renderWithProviders,
} from '../../test-utils/renderWithProviders';
import { SharedItemScreen } from '../SharedItemScreen';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

jest.mock('expo-router', () => ({
  Redirect: jest.fn(() => null),
  Stack: { Screen: () => null },
  useLocalSearchParams: jest.fn(),
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const ITEM_ID = 'b2222222-2222-4222-8222-222222222222';
const EXPIRED = "This link doesn't work anymore";

function renderScreen(shareToken: string | undefined, response: Response) {
  const authenticatedApiFetch = jest.fn().mockResolvedValue(response);

  mockSession({ authenticatedApiFetch });
  jest
    .mocked(useLocalSearchParams)
    .mockReturnValue(shareToken ? { share_token: shareToken } : {});
  renderWithProviders(<SharedItemScreen />);

  return authenticatedApiFetch;
}

function detailResponse(sharesCircle: boolean) {
  return jsonResponse({
    item: {
      id: ITEM_ID,
      name: 'Cordless drill',
      description: null,
      available: true,
      is_giveaway: false,
      giveaway_visibility: null,
      claim_status: null,
      created_at: '2026-05-26T18:30:00+00:00',
      image_url: null,
      owner: null,
      category: { id: 'c3333333-3333-4333-8333-333333333333', name: 'Tools' },
      tags: [],
      images: [],
      claimed_by: null,
      current_loan: null,
      viewer_interest_status: null,
      interested_count: null,
    },
    viewer: {
      is_owner: false,
      shares_circle_with_owner: sharesCircle,
      is_active_borrower: false,
    },
  });
}

describe('<SharedItemScreen />', () => {
  beforeEach(() => jest.clearAllMocks());

  test.each([
    ['keeps the token for someone outside', false, '?share_token=a.b'],
    ['drops the token for someone inside', true, ''],
  ])('%s the circles', async (_name, sharesCircle, query) => {
    const apiFetch = renderScreen('a.b', detailResponse(sharesCircle));

    await waitFor(() =>
      expect(jest.mocked(Redirect).mock.calls[0]?.[0].href).toBe(
        `/item/${ITEM_ID}${query}`,
      ),
    );
    expect(apiFetch.mock.calls[0][0]).toBe('/items/shared?share_token=a.b');
  });

  test('explains an expired link', async () => {
    renderScreen(
      'a.b',
      jsonResponse({ error: { code: 'NOT_FOUND', message: 'No.' } }, 404),
    );

    expect(await screen.findByText(EXPIRED)).toBeTruthy();
  });

  test('a link without a token asks the server nothing', () => {
    const apiFetch = renderScreen(undefined, jsonResponse({}));

    expect(screen.getByText(EXPIRED)).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
