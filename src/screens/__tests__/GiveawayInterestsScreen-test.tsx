import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import type { ApiFetch } from '../../lib/api';
import type { UserSummary } from '../../lib/parse';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  getRequestBody,
  jsonResponse,
  mockApiFetch,
  mockSession,
  renderWithProviders,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { GiveawayInterestsScreen } from '../GiveawayInterestsScreen';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockPush = jest.fn();
const mockCanGoBack = jest.fn(() => true);

jest.mock('expo-router', () => ({
  Stack: {
    Screen: ({ options }: { options?: { title?: string } }) => {
      const { Text } =
        jest.requireActual<typeof import('react-native')>('react-native');
      return <Text testID="screen-title">{options?.title}</Text>;
    },
  },
  useRouter: () => ({
    replace: mockReplace,
    back: mockBack,
    push: mockPush,
    canGoBack: mockCanGoBack,
  }),
  useLocalSearchParams: jest.fn(),
  useFocusEffect: jest.fn(),
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const ITEM_ID = 'f6666666-6666-4666-8666-666666666666';
const INTERESTS_PATH = `/items/${ITEM_ID}/giveaway-interests`;
const SELECT_ROUTE = `POST /items/${ITEM_ID}/recipient/select`;
const CHANGE_ROUTE = `POST /items/${ITEM_ID}/recipient/change`;

function buildUser(id: string, first: string): UserSummary {
  return {
    id,
    first_name: first,
    last_name: 'Example',
    full_name: `${first} Example`,
    profile_image_url: null,
    profile_viewable: false,
  };
}

const owner = buildUser('a0000000-0000-4000-8000-000000000000', 'Oli');
const ana = buildUser('a1111111-1111-4111-8111-111111111111', 'Ana');
const ben = buildUser('b2222222-2222-4222-8222-222222222222', 'Ben');
const cal = buildUser('c3333333-3333-4333-8333-333333333333', 'Cal');

function buildInterest(
  id: string,
  user: UserSummary,
  overrides?: Record<string, unknown>,
) {
  return {
    id,
    status: 'active',
    created_at: '2026-01-15T12:00:00+00:00',
    message: null,
    user,
    conversation_message_id: null,
    unread_count: 0,
    message_count: 0,
    ...overrides,
  };
}

const ANA_INTEREST = buildInterest(
  '11111111-aaaa-4aaa-8aaa-111111111111',
  ana,
  {
    message: 'I could use this for my garden.',
    conversation_message_id: 'e5555555-5555-4555-8555-555555555555',
    message_count: 3,
    unread_count: 2,
  },
);
const BEN_INTEREST = buildInterest(
  '22222222-bbbb-4bbb-8bbb-222222222222',
  ben,
  {
    message_count: 1,
  },
);
const CAL_INTEREST = buildInterest('33333333-cccc-4ccc-8ccc-333333333333', cal);

type Actions = {
  select_recipient: boolean;
  change_recipient: boolean;
  release_to_all: boolean;
  confirm_handoff: boolean;
};

const SELECT_ACTIONS: Actions = {
  select_recipient: true,
  change_recipient: false,
  release_to_all: false,
  confirm_handoff: false,
};
const CHANGE_ACTIONS: Actions = {
  select_recipient: false,
  change_recipient: true,
  release_to_all: true,
  confirm_handoff: true,
};
const NO_ACTIONS: Actions = {
  select_recipient: false,
  change_recipient: false,
  release_to_all: false,
  confirm_handoff: false,
};

function buildCollection(
  actions: Actions,
  interests: unknown[] = [ANA_INTEREST, BEN_INTEREST, CAL_INTEREST],
) {
  return {
    item: {
      id: ITEM_ID,
      claim_status: actions.change_recipient ? 'pending_pickup' : null,
      claimed_by: actions.change_recipient ? ben.id : null,
      interested_count: interests.length,
    },
    actions,
    interests,
  };
}

const ITEM = {
  id: ITEM_ID,
  name: 'Garden hose',
  description: 'Free to a good home.',
  available: true,
  is_giveaway: true,
  giveaway_visibility: 'public',
  claim_status: 'pending_pickup',
  created_at: '2026-01-10T12:00:00+00:00',
  image_url: null,
  owner,
  category: { id: 'd4444444-4444-4444-8444-444444444444', name: 'Garden' },
  tags: [],
  images: [],
  claimed_by: ana,
  current_loan: null,
  viewer_interest_status: null,
  interested_count: 3,
};

const MUTATION_RESPONSE = {
  item: ITEM,
  selected_interest: {
    id: ANA_INTEREST.id,
    status: 'selected',
    created_at: ANA_INTEREST.created_at,
    message: ANA_INTEREST.message,
    user: ana,
  },
};

function renderScreen(
  routes: Record<string, MockRoute>,
  wrap?: (fetch: ApiFetch) => ApiFetch,
) {
  const base = mockApiFetch({
    [SELECT_ROUTE]: MUTATION_RESPONSE,
    [CHANGE_ROUTE]: MUTATION_RESPONSE,
    ...routes,
  });
  const apiFetch = wrap ? jest.fn(wrap(base)) : base;
  mockSession({ authenticatedApiFetch: apiFetch });
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: ITEM_ID });
  renderWithProviders(<GiveawayInterestsScreen />);

  return apiFetch;
}

function postBodies(apiFetch: jest.Mock) {
  return (apiFetch.mock.calls as Parameters<ApiFetch>[])
    .filter(([, init]) => init?.method === 'POST')
    .map(([path, init]) => ({ path, body: getRequestBody(init) }));
}

function getCalls(apiFetch: jest.Mock) {
  return (apiFetch.mock.calls as Parameters<ApiFetch>[]).filter(
    ([path, init]) => path === INTERESTS_PATH && !init?.method,
  ).length;
}

function radio(name: string) {
  return screen.getByRole('radio', { name: new RegExp(`^${name}`) });
}

function giveButton() {
  return screen.getByRole('button', { name: 'Give it to this person' });
}

function dialog() {
  return within(screen.getByTestId('confirm-dialog'));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack.mockReturnValue(true);
});

describe('<GiveawayInterestsScreen />', () => {
  test('shows a loading state, then the interested people', async () => {
    renderScreen({ [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS) });

    expect(screen.getByLabelText('Loading interested people')).toBeTruthy();
    expect(await screen.findByText('Ana Example')).toBeTruthy();
    expect(screen.getByTestId('screen-title')).toHaveTextContent(
      'Choose who gets it',
    );

    const anaRow = within(
      screen.getByTestId(`interest-row-${ANA_INTEREST.id}`),
    );
    expect(anaRow.getByText(/^Asked /)).toBeTruthy();
    expect(anaRow.getByText('“I could use this for my garden.”')).toBeTruthy();
    expect(
      screen.getByRole('radio', { name: /I could use this for my garden\./ }),
    ).toBeTruthy();
    expect(anaRow.getByText('3 messages · 2 new')).toBeTruthy();

    const benRow = within(
      screen.getByTestId(`interest-row-${BEN_INTEREST.id}`),
    );
    expect(benRow.getByText('1 message')).toBeTruthy();
    expect(benRow.queryByText('View chat')).toBeNull();
    expect(
      within(screen.getByTestId(`interest-row-${CAL_INTEREST.id}`)).getByText(
        '0 messages',
      ),
    ).toBeTruthy();
  });

  test('opens the chat from "View chat"', async () => {
    renderScreen({ [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS) });

    fireEvent.press(
      await screen.findByRole('link', { name: 'View chat with Ana Example' }),
    );
    expect(mockPush).toHaveBeenCalledWith(
      `/message/${ANA_INTEREST.conversation_message_id}`,
    );
  });

  test.each([
    ['403', 403, 'FORBIDDEN'],
    ['404', 404, 'NOT_FOUND'],
  ])('shows the unavailable state on a %s', async (_label, status, code) => {
    renderScreen({
      [INTERESTS_PATH]: jsonResponse(
        { error: { code, message: 'Nope.' } },
        status,
      ),
    });

    expect(
      await screen.findByText("This giveaway isn't available."),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
  });

  test('shows the empty state when no one has asked', async () => {
    renderScreen({ [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS, []) });

    expect(await screen.findByText('No one has asked yet')).toBeTruthy();
  });

  test('shows the error state for an invalid id without fetching', () => {
    const apiFetch = mockApiFetch({});
    mockSession({ authenticatedApiFetch: apiFetch });
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'not-a-uuid' });
    renderWithProviders(<GiveawayInterestsScreen />);

    expect(screen.getByText("This giveaway isn't available.")).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  test('picks a person, confirms, and sends a manual selection', async () => {
    const apiFetch = renderScreen({
      [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS),
    });
    await screen.findByText('Ana Example');

    expect(giveButton()).toBeDisabled();

    fireEvent.press(radio('Ben Example'));
    expect(radio('Ben Example')).toBeChecked();
    expect(radio('Ana Example')).not.toBeChecked();
    expect(giveButton()).toBeEnabled();

    fireEvent.press(giveButton());
    expect(dialog().getByText('Give it to Ben Example?')).toBeTruthy();
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(postBodies(apiFetch)).toEqual([
      {
        path: `/items/${ITEM_ID}/recipient/select`,
        body: { selection_method: 'manual', user_id: ben.id },
      },
    ]);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('returns to the item when there is nothing to go back to', async () => {
    mockCanGoBack.mockReturnValue(false);
    renderScreen({ [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS) });
    await screen.findByText('Ana Example');

    fireEvent.press(screen.getByRole('button', { name: 'First to ask' }));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith(`/item/${ITEM_ID}`),
    );
    expect(mockBack).not.toHaveBeenCalled();
  });

  test.each([
    ['First to ask', 'first'],
    ['Pick at random', 'random'],
  ])('select mode: "%s" confirms and sends %s', async (label, method) => {
    const apiFetch = renderScreen({
      [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS),
    });
    await screen.findByText('Or let Meutch pick');

    expect(screen.queryByRole('button', { name: 'Next in line' })).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: label }));
    expect(postBodies(apiFetch)).toEqual([]);
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(postBodies(apiFetch)).toEqual([
      {
        path: `/items/${ITEM_ID}/recipient/select`,
        body: { selection_method: method },
      },
    ]);
  });

  test.each([
    ['Next in line', 'next'],
    ['Pick at random', 'random'],
  ])('change mode: "%s" confirms and sends %s', async (label, method) => {
    const apiFetch = renderScreen({
      [INTERESTS_PATH]: buildCollection(CHANGE_ACTIONS, [
        ANA_INTEREST,
        { ...BEN_INTEREST, status: 'selected' },
      ]),
    });
    await screen.findByText('Or let Meutch pick');

    expect(screen.queryByRole('button', { name: 'First to ask' })).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: label }));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(postBodies(apiFetch)).toEqual([
      {
        path: `/items/${ITEM_ID}/recipient/change`,
        body: { selection_method: method },
      },
    ]);
  });

  test('change mode: the current pick is badged and cannot be chosen', async () => {
    const apiFetch = renderScreen({
      [INTERESTS_PATH]: buildCollection(CHANGE_ACTIONS, [
        ANA_INTEREST,
        { ...BEN_INTEREST, status: 'selected' },
      ]),
    });
    await screen.findByText('Ana Example');

    expect(screen.getByTestId('screen-title')).toHaveTextContent(
      'Choose someone else',
    );
    expect(
      within(screen.getByTestId(`interest-row-${BEN_INTEREST.id}`)).getByText(
        'Chosen now',
      ),
    ).toBeTruthy();
    expect(radio('Ben Example')).toBeDisabled();

    fireEvent.press(radio('Ben Example'));
    expect(giveButton()).toBeDisabled();

    fireEvent.press(radio('Ana Example'));
    fireEvent.press(giveButton());
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(postBodies(apiFetch)[0]).toEqual({
      path: `/items/${ITEM_ID}/recipient/change`,
      body: { selection_method: 'manual', user_id: ana.id },
    });
  });

  test('read-only: lists people without choices', async () => {
    renderScreen({
      [INTERESTS_PATH]: buildCollection(NO_ACTIONS, [
        { ...ANA_INTEREST, status: 'selected' },
        BEN_INTEREST,
      ]),
    });
    await screen.findByText('Ana Example');

    expect(screen.getByTestId('screen-title')).toHaveTextContent(
      'Interested people',
    );
    expect(screen.getByTestId('giveaway-interests-note')).toBeTruthy();
    expect(screen.getByText('Chosen now')).toBeTruthy();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(
      screen.queryByRole('button', { name: 'Give it to this person' }),
    ).toBeNull();
    expect(screen.queryByText('Or let Meutch pick')).toBeNull();
    expect(screen.getByText('View chat')).toBeTruthy();
  });

  test.each([
    [400, 'INVALID_ACTION', 'Invalid selection. Please try again.', null],
    // A 404 shows the app's own copy, not the server text.
    [404, 'NOT_FOUND', 'Item not found.', "This isn't available anymore."],
    [409, 'CONFLICT', 'This item has already been claimed.', null],
  ])(
    'a %s keeps the screen open, shows why, and refetches the list',
    async (status, code, message, shown) => {
      const apiFetch = renderScreen({
        [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS),
        [SELECT_ROUTE]: jsonResponse({ error: { code, message } }, status),
      });
      await screen.findByText('Ana Example');
      expect(getCalls(apiFetch)).toBe(1);

      fireEvent.press(radio('Ana Example'));
      fireEvent.press(giveButton());
      fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

      expect(
        await screen.findByTestId('confirm-dialog-error'),
      ).toHaveTextContent(shown ?? message);
      await waitFor(() => expect(getCalls(apiFetch)).toBe(2));
      expect(mockBack).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();

      fireEvent.press(dialog().getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByTestId('confirm-dialog')).toBeNull();
      expect(screen.getByText('Ana Example')).toBeTruthy();
    },
  );

  test('a 409 that ends the choice keeps the dialog up until closed', async () => {
    let loads = 0;
    renderScreen({
      [INTERESTS_PATH]: () => {
        loads += 1;
        return buildCollection(loads === 1 ? SELECT_ACTIONS : NO_ACTIONS);
      },
      [SELECT_ROUTE]: jsonResponse(
        {
          error: {
            code: 'CONFLICT',
            message: 'This item has already been claimed.',
          },
        },
        409,
      ),
    });
    await screen.findByText('Ana Example');

    fireEvent.press(screen.getByRole('button', { name: 'First to ask' }));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(loads).toBe(2));
    await waitFor(() =>
      expect(screen.getByTestId('screen-title')).toHaveTextContent(
        'Interested people',
      ),
    );
    expect(screen.getByTestId('confirm-dialog-error')).toHaveTextContent(
      'This item has already been claimed.',
    );

    fireEvent.press(dialog().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(screen.getByTestId('giveaway-interests-note')).toBeTruthy();
  });

  test("shows a 403's server message in the dialog", async () => {
    renderScreen({
      [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS),
      [SELECT_ROUTE]: jsonResponse(
        {
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have permission to manage this giveaway.',
          },
        },
        403,
      ),
    });
    await screen.findByText('Ana Example');

    fireEvent.press(screen.getByRole('button', { name: 'Pick at random' }));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      'You do not have permission to manage this giveaway.',
    );
  });

  test('disables the buttons while the choice is sending', async () => {
    let settle: (response: Response) => void = () => {};
    const apiFetch = renderScreen(
      { [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS) },
      (base) => (path, init) =>
        init?.method === 'POST'
          ? new Promise<Response>((resolve) => (settle = resolve))
          : base(path, init),
    );
    await screen.findByText('Ana Example');

    fireEvent.press(radio('Ana Example'));
    fireEvent.press(giveButton());
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() =>
      expect(screen.getByTestId('confirm-dialog-confirm')).toBeDisabled(),
    );
    expect(dialog().getByText('Choosing...')).toBeTruthy();
    expect(dialog().getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(giveButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'First to ask' })).toBeDisabled();
    expect(radio('Ben Example')).toBeDisabled();

    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(postBodies(apiFetch as jest.Mock)).toHaveLength(1);

    // A mutation left pending at unmount reschedules its GC timer forever.
    settle(
      jsonResponse({ error: { code: 'CONFLICT', message: 'Done.' } }, 409),
    );
    expect(await screen.findByTestId('confirm-dialog-error')).toBeTruthy();
  });

  test('two quick confirms before a re-render post once', async () => {
    let settle: (response: Response) => void = () => {};
    const apiFetch = renderScreen(
      { [INTERESTS_PATH]: buildCollection(SELECT_ACTIONS) },
      (base) => (path, init) =>
        init?.method === 'POST'
          ? new Promise<Response>((resolve) => (settle = resolve))
          : base(path, init),
    );
    await screen.findByText('Ana Example');

    fireEvent.press(screen.getByRole('button', { name: 'First to ask' }));
    const confirmButton = screen.getByTestId('confirm-dialog-confirm');
    act(() => {
      fireEvent.press(confirmButton);
      fireEvent.press(confirmButton);
    });

    await waitFor(() =>
      expect(postBodies(apiFetch as jest.Mock)).toHaveLength(1),
    );

    settle(jsonResponse(MUTATION_RESPONSE));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(postBodies(apiFetch as jest.Mock)).toHaveLength(1);
  });
});
