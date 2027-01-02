import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';

import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  jsonResponse,
  mockApiFetch,
  mockSession,
  renderWithProviders,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { CategoryItemsScreen, TagItemsScreen } from '../ItemGroupScreen';

jest.mock('../../session/SessionProvider', () => ({
  useSession: jest.fn(),
}));

const mockPush = jest.fn();
const mockNavigate = jest.fn();

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    useFocusEffect: jest.fn(),
    useLocalSearchParams: jest.fn(),
    useRouter: () => ({ navigate: mockNavigate, push: mockPush }),
    Stack: {
      Screen: ({ options }: { options: { title: string } }) => (
        <Text testID="title">{options.title}</Text>
      ),
    },
  };
});

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const GROUP_ID = 'c5555555-5555-4555-8555-555555555555';
const CATEGORY_ID = 'c6666666-6666-4666-8666-666666666666';

function buildItem(index: number, name: string) {
  return {
    id: `b222222${index}-2222-4222-8222-222222222222`,
    name,
    description: null,
    available: true,
    is_giveaway: false,
    giveaway_visibility: null,
    claim_status: null,
    created_at: '2026-05-26T18:30:00+00:00',
    image_url: null,
    owner: {
      id: 'a1111111-1111-4111-8111-111111111111',
      first_name: 'Ada',
      last_name: 'Example',
      full_name: 'Ada Example',
      profile_image_url: null,
    },
    category: { id: CATEGORY_ID, name: 'Tools' },
    tags: [],
  };
}

function buildPage(items: ReturnType<typeof buildItem>[], page = 1, pages = 1) {
  const group = { id: GROUP_ID, name: 'Repair' };

  return {
    category: group,
    tag: group,
    items,
    pagination: {
      page,
      per_page: 12,
      total: items.length,
      pages,
      has_next: page < pages,
      has_prev: page > 1,
    },
  };
}

const circles = (count: number) => ({
  circles: [],
  pagination: {
    page: 1,
    per_page: 1,
    total: count,
    pages: count,
    has_next: false,
    has_prev: false,
  },
});

function setup(routes: Record<string, MockRoute>, id = GROUP_ID) {
  const apiFetch = mockApiFetch(routes);
  mockSession({ authenticatedApiFetch: apiFetch });
  jest.mocked(useLocalSearchParams).mockReturnValue({ id });
  return apiFetch;
}

const tagPath = `/tags/${GROUP_ID}/items`;
const categoryPath = `/categories/${GROUP_ID}/items`;

describe('ItemGroupScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('lists a category, and opens an item', async () => {
    setup({ [categoryPath]: buildPage([buildItem(1, 'Drill')]) });
    renderWithProviders(<CategoryItemsScreen />);

    fireEvent.press(await screen.findByText('Drill'));

    expect(screen.getByTestId('title')).toHaveTextContent('Items in "Repair"');
    expect(mockPush).toHaveBeenCalledWith(`/item/${buildItem(1, '').id}`);

    // The chip would only reopen this screen.
    mockPush.mockClear();
    fireEvent.press(screen.getByText('Tools'));
    expect(mockPush).not.toHaveBeenCalledWith(`/category/${CATEGORY_ID}`);
  });

  test("lists a tag, whose cards open the item's category", async () => {
    setup({ [tagPath]: buildPage([buildItem(1, 'Drill')]) });
    renderWithProviders(<TagItemsScreen />);

    fireEvent.press(await screen.findByText('Tools'));

    expect(screen.getByTestId('title')).toHaveTextContent(
      'Items tagged "Repair"',
    );
    expect(mockPush).toHaveBeenCalledWith(`/category/${CATEGORY_ID}`);
  });

  test('filters by item type', async () => {
    const apiFetch = setup({
      [tagPath]: buildPage([buildItem(1, 'Drill')]),
      [`${tagPath}?page=1&item_type=giveaways`]: buildPage([
        buildItem(2, 'Free lamp'),
      ]),
    });
    renderWithProviders(<TagItemsScreen />);
    await screen.findByText('Drill');

    fireEvent.press(screen.getByRole('tab', { name: 'Giveaways' }));

    expect(await screen.findByText('Free lamp')).toBeTruthy();
    expect(screen.queryByText('Drill')).toBeNull();
    expect(apiFetch.mock.calls[0][0]).toBe(`${tagPath}?page=1`);
  });

  test('loads the next page once, without repeating an item', async () => {
    const apiFetch = setup({
      [`${tagPath}?page=1`]: buildPage([buildItem(1, 'Drill')], 1, 2),
      [`${tagPath}?page=2`]: buildPage(
        [buildItem(1, 'Drill'), buildItem(2, 'Saw')],
        2,
        2,
      ),
    });
    renderWithProviders(<TagItemsScreen />);
    await screen.findByText('Drill');

    fireEvent(screen.getByTestId('item-group-list'), 'endReached');

    expect(await screen.findByText('Saw')).toBeTruthy();
    expect(screen.getAllByText('Drill')).toHaveLength(1);
    fireEvent(screen.getByTestId('item-group-list'), 'endReached');
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  test('says when nothing matches', async () => {
    setup({ [tagPath]: buildPage([]), '/circles': circles(1) });
    renderWithProviders(<TagItemsScreen />);

    expect(
      await screen.findByText('No items have the tag "Repair".'),
    ).toBeTruthy();
  });

  test('sends a member with no circles to find one', async () => {
    setup({ [categoryPath]: buildPage([]), '/circles': circles(0) });
    renderWithProviders(<CategoryItemsScreen />);

    fireEvent.press(await screen.findByText('Find circles'));

    expect(mockNavigate).toHaveBeenCalledWith('/circles?view=discover');
  });

  test('asks about circles again when an empty list is pulled', async () => {
    let circleCount = 0;
    setup({
      [categoryPath]: buildPage([]),
      '/circles': () => circles(circleCount),
    });
    renderWithProviders(<CategoryItemsScreen />);
    await screen.findByText('Find circles');

    circleCount = 1;
    act(() => {
      screen
        .getByTestId('empty-state-scroll')
        .props.refreshControl.props.onRefresh();
    });

    expect(await screen.findByText('No items in "Repair" yet.')).toBeTruthy();
  });

  test('refetches a stale list when the screen regains focus', async () => {
    let items = [buildItem(1, 'Drill'), buildItem(2, 'Saw')];
    setup({ [tagPath]: () => buildPage(items) });
    const { queryClient } = renderWithProviders(<TagItemsScreen />);
    await screen.findByText('Drill');

    const onFocus = jest.mocked(useFocusEffect).mock.lastCall![0];
    act(() => void onFocus());

    // Deleting an item from its detail screen only marks lists stale.
    items = [buildItem(2, 'Saw')];
    await queryClient.invalidateQueries({ refetchType: 'none' });
    act(() => void onFocus());

    await waitFor(() => expect(screen.queryByText('Drill')).toBeNull());
    expect(screen.getByText('Saw')).toBeTruthy();
  });

  test('explains an unknown category, and a malformed id asks for nothing', async () => {
    setup({
      [categoryPath]: jsonResponse(
        { error: { code: 'NOT_FOUND', message: 'Not found.' } },
        404,
      ),
    });
    const { unmount } = renderWithProviders(<CategoryItemsScreen />);
    expect(await screen.findByText('This category is gone')).toBeTruthy();
    unmount();

    const apiFetch = setup({}, 'not-an-id');
    renderWithProviders(<TagItemsScreen />);
    expect(screen.getByText('This tag is gone')).toBeTruthy();
    await waitFor(() => expect(apiFetch).not.toHaveBeenCalled());
  });
});
