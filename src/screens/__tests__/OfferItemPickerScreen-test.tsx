import { fireEvent, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import type { ApiFetch } from '../../lib/api';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  jsonResponse,
  mockSession,
  renderWithProviders,
} from '../../test-utils/renderWithProviders';
import { OfferItemPickerScreen } from '../OfferItemPickerScreen';

jest.mock('../../session/SessionProvider', () => ({
  useSession: jest.fn(),
}));

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: jest.fn(),
  useLocalSearchParams: jest.fn(),
  Stack: { Screen: jest.fn(() => null) },
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const REQUEST_ID = 'd2222222-2222-4222-8222-222222222222';
const DRILL_ID = 'b2222222-2222-4222-8222-222222222222';
const LAMP_ID = 'b4444444-4444-4444-8444-444444444444';
const CHAIR_ID = 'b5555555-5555-4555-8555-555555555555';

const OWNER = {
  id: 'a1111111-1111-4111-8111-111111111111',
  first_name: 'Ada',
  last_name: 'Example',
  full_name: 'Ada Example',
  profile_image_url: null,
};

function buildItem(
  id: string,
  name: string,
  claimStatus: string | null = null,
) {
  const isGiveaway = claimStatus !== null;

  return {
    id,
    name,
    description: null,
    available: true,
    is_giveaway: isGiveaway,
    giveaway_visibility: isGiveaway ? 'public' : null,
    claim_status: claimStatus,
    created_at: '2026-05-26T18:30:00+00:00',
    image_url: null,
    owner: OWNER,
    category: { id: 'c5555555-5555-4555-8555-555555555555', name: 'Tools' },
    tags: [],
  };
}

function buildItemsPage(items: ReturnType<typeof buildItem>[]) {
  return {
    items,
    pagination: {
      page: 1,
      per_page: 12,
      total: items.length,
      pages: 1,
      has_next: false,
      has_prev: false,
    },
  };
}

const drill = buildItem(DRILL_ID, 'Cordless drill');
const lamp = buildItem(LAMP_ID, 'Desk lamp', 'unclaimed');
const chair = buildItem(CHAIR_ID, 'Folding chair', 'claimed');

const apiFetch = jest.fn<Promise<Response>, [string, RequestInit?]>();

function routeItems(handler: (path: string) => Response) {
  apiFetch.mockImplementation(async (path) => {
    if (path.startsWith('/me/items')) {
      return handler(path);
    }

    throw new Error(`Unexpected request: ${path}`);
  });
}

function requestedPaths(): string[] {
  return apiFetch.mock.calls.map(([path]) => path);
}

function renderScreen(id: string = REQUEST_ID) {
  jest.mocked(useLocalSearchParams).mockReturnValue({ id });
  renderWithProviders(<OfferItemPickerScreen searchDebounceMs={0} />);
}

describe('<OfferItemPickerScreen />', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSession({ authenticatedApiFetch: apiFetch as unknown as ApiFetch });
  });

  test('lists lending items, then giveaways when the segment switches', async () => {
    routeItems((path) =>
      path.includes('kind=active_giveaways')
        ? jsonResponse(buildItemsPage([lamp, chair]))
        : jsonResponse(buildItemsPage([drill])),
    );

    renderScreen();

    expect(await screen.findByText('Cordless drill')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Given away' })).toBeNull();

    fireEvent.press(screen.getByRole('tab', { name: 'Giving away' }));

    expect(await screen.findByText('Desk lamp')).toBeTruthy();
    // A claimed giveaway can't be offered, so the picker hides it.
    expect(screen.queryByText('Folding chair')).toBeNull();
    expect(requestedPaths()).toEqual([
      '/me/items?kind=lending&page=1',
      '/me/items?kind=active_giveaways&page=1',
    ]);
  });

  test('tapping an item opens the message step for it', async () => {
    routeItems(() => jsonResponse(buildItemsPage([drill])));

    renderScreen();

    fireEvent.press(await screen.findByText('Cordless drill'));

    expect(mockPush).toHaveBeenCalledWith(
      `/request/${REQUEST_ID}/offer/${DRILL_ID}`,
    );
  });

  test('offers to list an item when there is nothing to offer', async () => {
    routeItems(() => jsonResponse(buildItemsPage([])));

    renderScreen();

    expect(
      await screen.findByText("You're not lending anything yet."),
    ).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'List an item' }));

    expect(mockPush).toHaveBeenCalledWith('/item/new');
  });

  test('says nothing is being given away on an empty Giving away tab', async () => {
    routeItems(() => jsonResponse(buildItemsPage([])));

    renderScreen();

    await screen.findByText("You're not lending anything yet.");
    fireEvent.press(screen.getByRole('tab', { name: 'Giving away' }));

    expect(
      await screen.findByText("You're not giving anything away right now."),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'List an item' })).toBeTruthy();
  });

  test('searches within the selected kind', async () => {
    routeItems((path) =>
      path.includes('q=')
        ? jsonResponse(buildItemsPage([]))
        : jsonResponse(buildItemsPage([drill])),
    );

    renderScreen();
    expect(await screen.findByText('Cordless drill')).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Search my items'), 'saw');

    expect(await screen.findByText('No items match “saw”')).toBeTruthy();
    expect(requestedPaths()).toContain('/me/items?kind=lending&page=1&q=saw');
  });

  test('shows the missing state for an id that is not a uuid', async () => {
    routeItems(() => jsonResponse(buildItemsPage([drill])));

    renderScreen('not-a-uuid');

    expect(await screen.findByText('This request is gone')).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
