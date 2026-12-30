import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { ItemDetail } from '../../lib/items';
import type { UserSummary } from '../../lib/parse';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  getRequestBody,
  jsonResponse,
  mockApiFetch,
  mockSession,
  renderWithProviders,
} from '../../test-utils/renderWithProviders';
import { GiveawayThreadBanner } from '../GiveawayThreadBanner';

jest.mock('../../session/SessionProvider', () => ({
  useSession: jest.fn(),
}));

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const ITEM_ID = 'f6666666-6666-4666-8666-666666666666';

const owner: UserSummary = {
  id: 'a1111111-1111-4111-8111-111111111111',
  first_name: 'Ana',
  last_name: 'Example',
  full_name: 'Ana Example',
  profile_image_url: null,
  profile_viewable: false,
};

const ben: UserSummary = {
  id: 'b2222222-2222-4222-8222-222222222222',
  first_name: 'Ben',
  last_name: 'Example',
  full_name: 'Ben Example',
  profile_image_url: null,
  profile_viewable: false,
};

function buildItem(overrides?: Partial<ItemDetail>): ItemDetail {
  return {
    id: ITEM_ID,
    name: 'Floor lamp',
    description: null,
    available: true,
    is_giveaway: true,
    giveaway_visibility: 'default',
    claim_status: 'unclaimed',
    created_at: '2026-05-26T18:30:00+00:00',
    image_url: null,
    owner,
    category: { id: 'c3333333-3333-4333-8333-333333333333', name: 'Home' },
    tags: [],
    images: [],
    claimed_by: null,
    current_loan: null,
    viewer_interest_status: null,
    interested_count: 0,
    ...overrides,
  };
}

function detail(overrides?: Partial<ItemDetail>, isOwner = true) {
  return {
    item: buildItem(overrides),
    viewer: {
      is_owner: isOwner,
      shares_circle_with_owner: true,
      is_active_borrower: false,
    },
  };
}

const SELECT_PATH = `POST /items/${ITEM_ID}/recipient/select`;

function renderBanner(
  routes: Parameters<typeof mockApiFetch>[0],
  otherUser: { id: string; first_name: string } | null = ben,
) {
  const authenticatedApiFetch = mockApiFetch(routes);

  mockSession({ authenticatedApiFetch });
  renderWithProviders(
    <GiveawayThreadBanner itemId={ITEM_ID} otherUser={otherUser} />,
  );

  return authenticatedApiFetch;
}

function errorBody(code: string, message: string, status: number) {
  return jsonResponse({ error: { code, message } }, status);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('<GiveawayThreadBanner />', () => {
  test('renders nothing while loading', () => {
    mockSession({
      authenticatedApiFetch: jest.fn(() => new Promise<Response>(() => {})),
    });
    renderWithProviders(
      <GiveawayThreadBanner itemId={ITEM_ID} otherUser={ben} />,
    );

    expect(screen.queryByTestId('giveaway-thread-banner')).toBeNull();
  });

  test('renders nothing for a loan item', async () => {
    const fetchMock = renderBanner({
      [`/items/${ITEM_ID}`]: detail({ is_giveaway: false, claim_status: null }),
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        screen.queryByTestId('giveaway-thread-banner'),
      ).not.toBeOnTheScreen(),
    );
  });

  test.each([
    [404, 'NOT_FOUND'],
    [403, 'FORBIDDEN'],
    [500, 'SERVER_ERROR'],
  ])('renders nothing on a %i', async (status, code) => {
    const fetchMock = renderBanner({
      [`/items/${ITEM_ID}`]: errorBody(code, 'Nope.', status),
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        screen.queryByTestId('giveaway-thread-banner'),
      ).not.toBeOnTheScreen(),
    );
    expect(screen.queryByText('Nope.')).toBeNull();
  });

  test('owner sees availability with the interested count', async () => {
    renderBanner({
      [`/items/${ITEM_ID}`]: detail({ interested_count: 3 }),
    });

    expect(await screen.findByText('Available, 3 interested')).toBeTruthy();
  });

  test('non-owner sees plain availability', async () => {
    renderBanner({
      [`/items/${ITEM_ID}`]: detail({ interested_count: 3 }, false),
    });

    expect(await screen.findByText('Available')).toBeTruthy();
  });

  test('pending pickup names the recipient', async () => {
    renderBanner({
      [`/items/${ITEM_ID}`]: detail({
        claim_status: 'pending_pickup',
        claimed_by: ben,
      }),
    });

    expect(await screen.findByText('Pending pickup by Ben')).toBeTruthy();
    expect(screen.queryByTestId('giveaway-thread-give')).toBeNull();
  });

  test('pending pickup without a recipient falls back', async () => {
    renderBanner({
      [`/items/${ITEM_ID}`]: detail({
        claim_status: 'pending_pickup',
        claimed_by: null,
      }),
    });

    expect(await screen.findByText('Pending pickup')).toBeTruthy();
  });

  test('claimed shows given away and no button', async () => {
    renderBanner({
      [`/items/${ITEM_ID}`]: detail({ claim_status: 'claimed' }),
    });

    expect(await screen.findByText('Given away')).toBeTruthy();
    expect(screen.queryByTestId('giveaway-thread-give')).toBeNull();
  });

  test('the banner opens the item', async () => {
    renderBanner({ [`/items/${ITEM_ID}`]: detail() });

    fireEvent.press(await screen.findByLabelText('View giveaway, Available'));

    expect(mockPush).toHaveBeenCalledWith(`/item/${ITEM_ID}`);
  });

  test('non-owners never see the button', async () => {
    renderBanner({ [`/items/${ITEM_ID}`]: detail({}, false) });

    expect(await screen.findByText('Available')).toBeTruthy();
    expect(screen.queryByTestId('giveaway-thread-give')).toBeNull();
  });

  test('no button when the other participant is unknown', async () => {
    renderBanner({ [`/items/${ITEM_ID}`]: detail() }, null);

    expect(await screen.findByText('Available')).toBeTruthy();
    expect(screen.queryByTestId('giveaway-thread-give')).toBeNull();
  });

  test('owner confirms and posts a manual select for the other user', async () => {
    const fetchMock = renderBanner({
      [`/items/${ITEM_ID}`]: detail(),
      [SELECT_PATH]: jsonResponse({
        item: buildItem({ claim_status: 'pending_pickup', claimed_by: ben }),
        selected_interest: {
          id: 'd4444444-4444-4444-8444-444444444444',
          status: 'selected',
          created_at: '2026-05-27T10:00:00+00:00',
          message: null,
          user: ben,
        },
      }),
    });

    fireEvent.press(await screen.findByTestId('giveaway-thread-give'));

    expect(screen.getByText('Give it to Ben?')).toBeTruthy();
    expect(
      screen.getByText('They will get a message to arrange pickup.'),
    ).toBeTruthy();

    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() =>
      expect(screen.queryByTestId('confirm-dialog')).not.toBeOnTheScreen(),
    );

    const call = fetchMock.mock.calls.find(([path, init]) => {
      return (
        path === `/items/${ITEM_ID}/recipient/select` && init?.method === 'POST'
      );
    });

    expect(getRequestBody(call?.[1])).toEqual({
      selection_method: 'manual',
      user_id: ben.id,
    });
  });

  test('shows the 400 message verbatim', async () => {
    const message =
      'You can only select someone who has asked about this giveaway.';

    renderBanner({
      [`/items/${ITEM_ID}`]: detail(),
      [SELECT_PATH]: errorBody('INVALID_ACTION', message, 400),
    });

    fireEvent.press(await screen.findByTestId('giveaway-thread-give'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      message,
    );
  });

  test('shows a 409 conflict message', async () => {
    renderBanner({
      [`/items/${ITEM_ID}`]: detail(),
      [SELECT_PATH]: errorBody(
        'CONFLICT',
        'That item was already claimed.',
        409,
      ),
    });

    fireEvent.press(await screen.findByTestId('giveaway-thread-give'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      'That item was already claimed.',
    );
  });

  test('cancel closes the dialog without posting', async () => {
    const fetchMock = renderBanner({ [`/items/${ITEM_ID}`]: detail() });

    fireEvent.press(await screen.findByTestId('giveaway-thread-give'));
    fireEvent.press(screen.getByText('Cancel'));

    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'POST'),
    ).toBe(false);
  });

  test('confirm is disabled while the request is pending', async () => {
    let settle: (response: Response) => void = () => {};
    const authenticatedApiFetch = jest.fn((path: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? new Promise<Response>((resolve) => (settle = resolve))
        : Promise.resolve(jsonResponse(detail())),
    );

    mockSession({ authenticatedApiFetch });
    renderWithProviders(
      <GiveawayThreadBanner itemId={ITEM_ID} otherUser={ben} />,
    );

    fireEvent.press(await screen.findByTestId('giveaway-thread-give'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(
      await screen.findByRole('button', { name: 'Giving...', disabled: true }),
    ).toBeTruthy();

    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(
      authenticatedApiFetch.mock.calls.filter(
        ([, init]) => init?.method === 'POST',
      ),
    ).toHaveLength(1);

    settle(errorBody('CONFLICT', 'Done.', 409));
    expect(await screen.findByTestId('confirm-dialog-error')).toBeTruthy();
  });
});
