import type { ApiFetch } from '../api';
import {
  changeRecipient,
  fetchGiveawayInterests,
  GIVEAWAY_ACTIONS,
  parseGiveawayInterestCollection,
  parseGiveawayItemResponse,
  parseRecipientMutationResponse,
  performGiveawayAction,
  selectRecipient,
} from '../giveaways';

function createMockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn(async () => body),
    clone: jest.fn(() => createMockResponse(body, status)),
  } as unknown as Response;
}

function mockFetch(body: unknown, status = 200) {
  const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

  fetchImpl.mockResolvedValueOnce(createMockResponse(body, status));

  return fetchImpl;
}

const ITEM_ID = '22222222-2222-4222-8222-222222222222';
const INTEREST_ID = '77777777-7777-4777-8777-777777777777';
const MESSAGE_ID = '33333333-3333-4333-8333-333333333333';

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

function createItemDetail(overrides?: Record<string, unknown>) {
  return {
    id: ITEM_ID,
    name: 'Bookshelf',
    description: null,
    available: false,
    is_giveaway: true,
    giveaway_visibility: 'default',
    claim_status: 'pending_pickup',
    created_at: '2026-05-26T18:30:00+00:00',
    image_url: null,
    owner: ana,
    category: { id: 'c3333333-3333-4333-8333-333333333333', name: 'Home' },
    tags: [],
    images: [],
    claimed_by: ben,
    current_loan: null,
    viewer_interest_status: null,
    interested_count: 2,
    ...overrides,
  };
}

function createInterest(overrides?: Record<string, unknown>) {
  return {
    id: INTEREST_ID,
    status: 'active',
    created_at: '2026-05-27T10:00:00+00:00',
    message: 'I would love this.',
    user: ben,
    conversation_message_id: MESSAGE_ID,
    unread_count: 1,
    message_count: 3,
    ...overrides,
  };
}

function createCollection(overrides?: Record<string, unknown>) {
  return {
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
    interests: [createInterest()],
    ...overrides,
  };
}

function createMutation(overrides?: Record<string, unknown>) {
  const { conversation_message_id, unread_count, message_count, ...selected } =
    createInterest({ status: 'selected' });

  void conversation_message_id;
  void unread_count;
  void message_count;

  return {
    item: createItemDetail(),
    selected_interest: selected,
    ...overrides,
  };
}

describe('fetchGiveawayInterests', () => {
  it('requests the interests path and parses the collection', async () => {
    const fetchImpl = mockFetch(createCollection());
    const signal = new AbortController().signal;

    const result = await fetchGiveawayInterests(fetchImpl, ITEM_ID, {
      signal,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      `/items/${ITEM_ID}/giveaway-interests`,
      { signal },
    );
    expect(result.item).toEqual({
      id: ITEM_ID,
      claim_status: 'unclaimed',
      claimed_by: null,
      interested_count: 1,
    });
    expect(result.actions.select_recipient).toBe(true);
    expect(result.interests).toEqual([createInterest()]);
  });

  it('encodes the item id', async () => {
    const fetchImpl = mockFetch(createCollection());

    await fetchGiveawayInterests(fetchImpl, 'a/b');

    expect(fetchImpl.mock.calls[0][0]).toBe('/items/a%2Fb/giveaway-interests');
  });

  it('propagates error responses', async () => {
    const fetchImpl = mockFetch(
      { error: { code: 'FORBIDDEN', message: 'Nope.' } },
      403,
    );

    await expect(fetchGiveawayInterests(fetchImpl, ITEM_ID)).rejects.toThrow(
      'Nope.',
    );
  });
});

describe('parseGiveawayInterestCollection', () => {
  it('accepts a bare claimed_by id and null thread fields', () => {
    const result = parseGiveawayInterestCollection(
      createCollection({
        item: {
          id: ITEM_ID,
          claim_status: 'pending_pickup',
          claimed_by: ben.id,
          interested_count: 2,
        },
        interests: [
          createInterest({
            status: 'selected',
            message: null,
            conversation_message_id: null,
            unread_count: 0,
            message_count: 0,
          }),
        ],
      }),
    );

    expect(result.item.claimed_by).toBe(ben.id);
    expect(result.item.claim_status).toBe('pending_pickup');
    expect(result.interests[0]).toMatchObject({
      status: 'selected',
      message: null,
      conversation_message_id: null,
    });
  });

  it.each([
    ['non-object', 'nope'],
    ['missing item', createCollection({ item: undefined })],
    [
      'object claimed_by',
      createCollection({
        item: {
          id: ITEM_ID,
          claim_status: null,
          claimed_by: ben,
          interested_count: 1,
        },
      }),
    ],
    [
      'string interested_count',
      createCollection({
        item: {
          id: ITEM_ID,
          claim_status: null,
          claimed_by: null,
          interested_count: '1',
        },
      }),
    ],
    ['missing actions', createCollection({ actions: undefined })],
    [
      'non-boolean action',
      createCollection({
        actions: {
          select_recipient: 'yes',
          change_recipient: false,
          release_to_all: false,
          confirm_handoff: false,
        },
      }),
    ],
    ['interests not an array', createCollection({ interests: {} })],
  ])('rejects %s', (_label, payload) => {
    expect(() => parseGiveawayInterestCollection(payload)).toThrow(
      'Invalid giveaway interests payload.',
    );
  });

  it.each([
    ['unknown status', { status: 'withdrawn' }],
    ['missing id', { id: undefined }],
    ['missing created_at', { created_at: undefined }],
    ['numeric message', { message: 5 }],
    ['missing user', { user: undefined }],
    ['numeric conversation_message_id', { conversation_message_id: 5 }],
    ['string unread_count', { unread_count: '1' }],
    ['missing message_count', { message_count: undefined }],
  ])('rejects an interest with %s', (_label, overrides) => {
    expect(() =>
      parseGiveawayInterestCollection(
        createCollection({ interests: [createInterest(overrides)] }),
      ),
    ).toThrow('Invalid giveaway interest payload.');
  });
});

describe('selectRecipient and changeRecipient', () => {
  it('posts a non-manual select without user_id', async () => {
    const fetchImpl = mockFetch(createMutation());

    const result = await selectRecipient(fetchImpl, ITEM_ID, {
      method: 'first',
      userId: ben.id,
    });

    const [path, init] = fetchImpl.mock.calls[0];

    expect(path).toBe(`/items/${ITEM_ID}/recipient/select`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      selection_method: 'first',
    });
    expect(result.item.claim_status).toBe('pending_pickup');
    expect(result.selected_interest.status).toBe('selected');
    expect(result.selected_interest.user.full_name).toBe('Ben Example');
  });

  it('posts a manual select with user_id', async () => {
    const fetchImpl = mockFetch(createMutation());

    await selectRecipient(fetchImpl, ITEM_ID, {
      method: 'manual',
      userId: ben.id,
    });

    expect(JSON.parse(fetchImpl.mock.calls[0][1]?.body as string)).toEqual({
      selection_method: 'manual',
      user_id: ben.id,
    });
  });

  it('posts a non-manual change without user_id', async () => {
    const fetchImpl = mockFetch(createMutation());

    await changeRecipient(fetchImpl, ITEM_ID, {
      method: 'next',
      userId: ben.id,
    });

    const [path, init] = fetchImpl.mock.calls[0];

    expect(path).toBe(`/items/${ITEM_ID}/recipient/change`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      selection_method: 'next',
    });
  });

  it('posts a manual change with user_id', async () => {
    const fetchImpl = mockFetch(createMutation());

    await changeRecipient(fetchImpl, ITEM_ID, {
      method: 'manual',
      userId: ben.id,
    });

    expect(JSON.parse(fetchImpl.mock.calls[0][1]?.body as string)).toEqual({
      selection_method: 'manual',
      user_id: ben.id,
    });
  });

  it('propagates error responses', async () => {
    const select = mockFetch(
      { error: { code: 'CONFLICT', message: 'Already claimed.' } },
      409,
    );
    const change = mockFetch(
      { error: { code: 'CONFLICT', message: 'No one else.' } },
      409,
    );

    await expect(
      selectRecipient(select, ITEM_ID, { method: 'random' }),
    ).rejects.toThrow('Already claimed.');
    await expect(
      changeRecipient(change, ITEM_ID, { method: 'next' }),
    ).rejects.toThrow('No one else.');
  });

  it('rejects a malformed response', async () => {
    const fetchImpl = mockFetch({ item: createItemDetail() });

    await expect(
      selectRecipient(fetchImpl, ITEM_ID, { method: 'first' }),
    ).rejects.toThrow('Invalid giveaway interest payload.');
  });
});

describe('parseRecipientMutationResponse', () => {
  it('parses the item and selected interest', () => {
    const result = parseRecipientMutationResponse(createMutation());

    expect(result.item.id).toBe(ITEM_ID);
    expect(result.selected_interest.id).toBe(INTEREST_ID);
    expect(result.selected_interest).not.toHaveProperty('unread_count');
  });

  it.each([
    ['non-object', null],
    ['missing item', createMutation({ item: undefined })],
    ['invalid item', createMutation({ item: { id: ITEM_ID } })],
    [
      'missing selected_interest',
      createMutation({ selected_interest: undefined }),
    ],
  ])('rejects %s', (_label, payload) => {
    expect(() => parseRecipientMutationResponse(payload)).toThrow(
      /^Invalid (recipient mutation|giveaway interest|item)/,
    );
  });

  it('throws the mutation message for a non-object', () => {
    expect(() => parseRecipientMutationResponse(null)).toThrow(
      'Invalid recipient mutation payload.',
    );
  });
});

describe('performGiveawayAction', () => {
  it.each(GIVEAWAY_ACTIONS)('posts %s without a body', async (action) => {
    const fetchImpl = mockFetch({ item: createItemDetail() });

    const result = await performGiveawayAction(fetchImpl, ITEM_ID, action);

    expect(fetchImpl).toHaveBeenCalledWith(`/items/${ITEM_ID}/${action}`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    expect(result.item.id).toBe(ITEM_ID);
  });

  it('propagates error responses', async () => {
    const fetchImpl = mockFetch(
      { error: { code: 'CONFLICT', message: 'Not pending pickup.' } },
      409,
    );

    await expect(
      performGiveawayAction(fetchImpl, ITEM_ID, 'confirm-handoff'),
    ).rejects.toThrow('Not pending pickup.');
  });

  it('rejects a response without an item', async () => {
    const fetchImpl = mockFetch({});

    await expect(
      performGiveawayAction(fetchImpl, ITEM_ID, 'release-to-all'),
    ).rejects.toThrow();
  });
});

describe('parseGiveawayItemResponse', () => {
  it('parses an item without a viewer', () => {
    expect(
      parseGiveawayItemResponse({ item: createItemDetail() }).item.id,
    ).toBe(ITEM_ID);
  });

  it.each([
    ['non-object', 'nope'],
    ['missing item', {}],
  ])('rejects %s', (_label, payload) => {
    expect(() => parseGiveawayItemResponse(payload)).toThrow();
  });

  it('throws the giveaway item message for a non-object', () => {
    expect(() => parseGiveawayItemResponse(null)).toThrow(
      'Invalid giveaway item payload.',
    );
  });
});
