import {
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';

import type { ItemDetail } from '../../lib/items';
import type { UserSummary } from '../../lib/parse';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  jsonResponse,
  mockApiFetch,
  mockSession,
  renderWithProviders,
} from '../../test-utils/renderWithProviders';
import {
  describeGiveawayActions,
  GiveawayOwnerActions,
} from '../GiveawayOwnerActions';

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

const recipient: UserSummary = {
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

function renderActions(
  item: ItemDetail,
  routes: Parameters<typeof mockApiFetch>[0] = {},
) {
  const authenticatedApiFetch = mockApiFetch(routes);

  mockSession({ authenticatedApiFetch });
  renderWithProviders(<GiveawayOwnerActions item={item} />);

  return authenticatedApiFetch;
}

function kinds(overrides: Partial<ItemDetail>) {
  return describeGiveawayActions(buildItem(overrides)).map((a) => a.kind);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('describeGiveawayActions', () => {
  test('unclaimed with no interest can only be marked given away', () => {
    expect(kinds({})).toEqual(['mark-given-away']);
  });

  test('a null claim status counts as unclaimed', () => {
    expect(kinds({ claim_status: null, interested_count: null })).toEqual([
      'mark-given-away',
    ]);
  });

  test('unclaimed with interest adds the interested list with a count', () => {
    const actions = describeGiveawayActions(buildItem({ interested_count: 3 }));

    expect(actions.map((a) => a.kind)).toEqual([
      'view-interests',
      'mark-given-away',
    ]);
    expect(actions[0].label).toBe('View interested people (3)');
    expect(actions[1].tone).toBe('destructive');
  });

  test('pending pickup with others interested offers handoff, change recipient and release', () => {
    const actions = describeGiveawayActions(
      buildItem({ claim_status: 'pending_pickup', interested_count: 2 }),
    );

    expect(actions.map((a) => [a.kind, a.tone])).toEqual([
      ['confirm-handoff', 'primary'],
      ['change-recipient', 'secondary'],
      ['release-to-all', 'destructive'],
    ]);
  });

  test('pending pickup with no one else interested hides change recipient', () => {
    expect(
      kinds({ claim_status: 'pending_pickup', interested_count: 0 }),
    ).toEqual(['confirm-handoff', 'release-to-all']);
    expect(
      kinds({ claim_status: 'pending_pickup', interested_count: null }),
    ).toEqual(['confirm-handoff', 'release-to-all']);
  });

  test('a claimed giveaway has no actions', () => {
    expect(kinds({ claim_status: 'claimed', interested_count: 2 })).toEqual([]);
  });
});

describe('<GiveawayOwnerActions />', () => {
  test('unclaimed with no interest shows the note and one button', () => {
    renderActions(buildItem());

    expect(screen.getByText('No one has asked yet')).toBeTruthy();
    expect(screen.queryByTestId('giveaway-action-view-interests')).toBeNull();
    expect(screen.getByTestId('giveaway-action-mark-given-away')).toBeTruthy();
  });

  test('unclaimed with interest links to the interested people', () => {
    renderActions(buildItem({ interested_count: 2 }));

    expect(screen.queryByText('No one has asked yet')).toBeNull();
    fireEvent.press(
      screen.getByRole('button', { name: 'View interested people (2)' }),
    );
    expect(mockPush).toHaveBeenCalledWith(`/item/${ITEM_ID}/interests`);
  });

  test('pending pickup shows all three buttons when others asked', () => {
    renderActions(
      buildItem({
        claim_status: 'pending_pickup',
        claimed_by: recipient,
        interested_count: 1,
      }),
    );

    expect(screen.queryByText('No one has asked yet')).toBeNull();
    expect(screen.getByTestId('giveaway-action-confirm-handoff')).toBeTruthy();
    expect(screen.getByTestId('giveaway-action-change-recipient')).toBeTruthy();
    expect(screen.getByTestId('giveaway-action-release-to-all')).toBeTruthy();
  });

  test('change recipient routes to the interested people', () => {
    renderActions(
      buildItem({
        claim_status: 'pending_pickup',
        claimed_by: recipient,
        interested_count: 1,
      }),
    );

    fireEvent.press(screen.getByTestId('giveaway-action-change-recipient'));
    expect(mockPush).toHaveBeenCalledWith(`/item/${ITEM_ID}/interests`);
  });

  test('renders nothing once claimed', () => {
    renderActions(buildItem({ claim_status: 'claimed' }));

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('giveaway-owner-actions')).toBeNull();
  });

  test('mark as given away explains itself, then posts', async () => {
    const authenticatedApiFetch = renderActions(buildItem(), {
      [`POST /items/${ITEM_ID}/mark-given-away`]: {
        item: buildItem({ claim_status: 'claimed' }),
      },
    });

    fireEvent.press(screen.getByTestId('giveaway-action-mark-given-away'));

    const dialog = screen.getByTestId('confirm-dialog');

    expect(within(dialog).getByText('Mark as given away?')).toBeTruthy();
    expect(
      within(dialog).getByText(
        'Use this if you gave it away outside Meutch. It will not record who got it.',
      ),
    ).toBeTruthy();
    expect(authenticatedApiFetch).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(screen.queryByTestId('confirm-dialog')).not.toBeOnTheScreen();
    });
    expect(authenticatedApiFetch.mock.calls[0][0]).toBe(
      `/items/${ITEM_ID}/mark-given-away`,
    );
    expect(authenticatedApiFetch.mock.calls[0][1]?.method).toBe('POST');
  });

  test('handoff asks first, then posts confirm-handoff', async () => {
    const item = buildItem({
      claim_status: 'pending_pickup',
      claimed_by: recipient,
    });
    const authenticatedApiFetch = renderActions(item, {
      [`POST /items/${ITEM_ID}/confirm-handoff`]: {
        item: { ...item, claim_status: 'claimed' },
      },
    });

    fireEvent.press(screen.getByTestId('giveaway-action-confirm-handoff'));
    expect(screen.getByText('Mark handoff complete?')).toBeTruthy();
    expect(
      screen.getByText('The recipient has the item. This cannot be undone.'),
    ).toBeTruthy();
    expect(authenticatedApiFetch).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(screen.queryByTestId('confirm-dialog')).not.toBeOnTheScreen();
    });
    expect(authenticatedApiFetch.mock.calls[0][0]).toBe(
      `/items/${ITEM_ID}/confirm-handoff`,
    );
  });

  test('release to everyone explains the pool, then posts release-to-all', async () => {
    const item = buildItem({
      claim_status: 'pending_pickup',
      claimed_by: recipient,
    });
    const authenticatedApiFetch = renderActions(item, {
      [`POST /items/${ITEM_ID}/release-to-all`]: {
        item: { ...item, claim_status: 'unclaimed', claimed_by: null },
      },
    });

    fireEvent.press(screen.getByTestId('giveaway-action-release-to-all'));
    expect(screen.getByText('Release to everyone?')).toBeTruthy();
    expect(
      screen.getByText(
        'It becomes available again, and everyone who asked stays in the pool.',
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(screen.queryByTestId('confirm-dialog')).not.toBeOnTheScreen();
    });
    expect(authenticatedApiFetch.mock.calls[0][0]).toBe(
      `/items/${ITEM_ID}/release-to-all`,
    );
  });

  test('keeping it sends nothing and closes the dialog', async () => {
    const authenticatedApiFetch = renderActions(buildItem());

    fireEvent.press(screen.getByTestId('giveaway-action-mark-given-away'));
    fireEvent.press(screen.getByRole('button', { name: 'Keep' }));

    await waitFor(() => {
      expect(screen.queryByTestId('confirm-dialog')).not.toBeOnTheScreen();
    });
    expect(authenticatedApiFetch).not.toHaveBeenCalled();
  });

  test('a 409 keeps the dialog open with the server message', async () => {
    renderActions(
      buildItem({ claim_status: 'pending_pickup', claimed_by: recipient }),
      {
        [`POST /items/${ITEM_ID}/confirm-handoff`]: jsonResponse(
          {
            error: {
              code: 'CONFLICT',
              message: 'This giveaway is not pending pickup.',
            },
          },
          409,
        ),
      },
    );

    fireEvent.press(screen.getByTestId('giveaway-action-confirm-handoff'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      'This giveaway is not pending pickup.',
    );
    expect(screen.getByTestId('confirm-dialog')).toBeTruthy();
  });

  test("shows a 403's own message", async () => {
    renderActions(buildItem(), {
      [`POST /items/${ITEM_ID}/mark-given-away`]: jsonResponse(
        {
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have permission to manage this giveaway.',
          },
        },
        403,
      ),
    });

    fireEvent.press(screen.getByTestId('giveaway-action-mark-given-away'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      'You do not have permission to manage this giveaway.',
    );
  });

  test('buttons are disabled while the request is pending', async () => {
    let settle: (response: Response) => void = () => {};
    const authenticatedApiFetch = jest.fn(
      () => new Promise<Response>((resolve) => (settle = resolve)),
    );

    mockSession({ authenticatedApiFetch });
    renderWithProviders(<GiveawayOwnerActions item={buildItem()} />);

    fireEvent.press(screen.getByTestId('giveaway-action-mark-given-away'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(
      await screen.findByRole('button', { name: 'Marking...', disabled: true }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Keep', disabled: true }),
    ).toBeTruthy();

    // A mutation left pending at unmount reschedules its GC timer forever.
    settle(
      jsonResponse({ error: { code: 'CONFLICT', message: 'Done.' } }, 409),
    );
    expect(await screen.findByTestId('confirm-dialog-error')).toBeTruthy();
  });

  test('a double tap on confirm posts once', async () => {
    const authenticatedApiFetch = renderActions(buildItem(), {
      [`POST /items/${ITEM_ID}/mark-given-away`]: {
        item: buildItem({ claim_status: 'claimed' }),
      },
    });

    fireEvent.press(screen.getByTestId('giveaway-action-mark-given-away'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(screen.queryByTestId('confirm-dialog')).not.toBeOnTheScreen();
    });
    expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  });
});
