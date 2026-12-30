import type { ApiFetch } from '../api';
import { isApiError } from '../api';
import {
  archiveConversation,
  bulkArchive,
  bulkMarkRead,
  bulkMarkUnread,
  bulkUnarchive,
  fetchConversations,
  fetchMessageThread,
  fetchUnreadCount,
  markAllRead,
  markThreadRead,
  replyToMessage,
  startConversation,
  unarchiveConversation,
} from '../messages';

function createMockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn(async () => body),
    clone: jest.fn(() => createMockResponse(body, status)),
  } as unknown as Response;
}

const VIEWER_ID = 'a1111111-1111-4111-8111-111111111111';
const OTHER_ID = 'b2222222-2222-4222-8222-222222222222';
const MESSAGE_ID = 'c3333333-3333-4333-8333-333333333333';
const CONVERSATION_ID = 'd4444444-4444-4444-8444-444444444444';
const ITEM_ID = 'e5555555-5555-4555-8555-555555555555';
const REQUEST_ID = 'f6666666-6666-4666-8666-666666666666';
const CIRCLE_ID = 'a7777777-7777-4777-8777-777777777777';
const LOAN_ID = 'b8888888-8888-4888-8888-888888888888';
const EXTENSION_ID = 'c9999999-9999-4999-8999-999999999999';

const extension = {
  id: EXTENSION_ID,
  status: 'pending',
  previous_end_date: '2026-06-08',
  proposed_end_date: '2026-06-15',
  message: 'Could I keep it another week?',
  created_at: '2026-06-04T09:00:00',
  responded_at: null,
};

const viewer = {
  id: VIEWER_ID,
  first_name: 'Ada',
  last_name: 'Example',
  full_name: 'Ada Example',
  profile_image_url: null,
  profile_viewable: false,
};

const otherUser = {
  id: OTHER_ID,
  first_name: 'Morgan',
  last_name: 'Member',
  full_name: 'Morgan Member',
  profile_image_url: null,
  profile_viewable: false,
};

function createMessage(overrides?: Record<string, unknown>) {
  return {
    id: MESSAGE_ID,
    body: 'Is this still available?',
    timestamp: '2026-05-26T18:30:00+00:00',
    is_read: false,
    sender: otherUser,
    recipient: viewer,
    ...overrides,
  };
}

function createConversation(
  overrides?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    conversation_id: CONVERSATION_ID,
    other_user: otherUser,
    latest_message: createMessage(),
    unread_count: 2,
    is_archived: false,
    item: null,
    item_request: null,
    circle: null,
    ...overrides,
  };
}

const itemContext = {
  id: ITEM_ID,
  name: 'Cordless drill',
  image_url: 'https://cdn.example.test/img/drill.jpg',
};

const requestContext = {
  id: REQUEST_ID,
  title: 'Need a melon baller',
  status: 'open',
  visibility: 'circles',
  expires_at: '2026-06-10T00:00:00+00:00',
};

const circleContext = {
  id: CIRCLE_ID,
  name: 'Oak Street',
  circle_type: 'neighborhood',
  image_url: 'https://cdn.example.test/img/oak.jpg',
};

const pagination = {
  page: 1,
  per_page: 20,
  total: 1,
  pages: 1,
  has_next: false,
  has_prev: false,
};

function createThread(
  overrides?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    conversation_id: CONVERSATION_ID,
    other_user: otherUser,
    shared_circles: [circleContext],
    item: itemContext,
    item_request: null,
    circle: null,
    active_loan: null,
    has_unread_messages: true,
    messages: [createMessage()],
    ...overrides,
  };
}

function getRequestPath(fetchImpl: jest.MockedFunction<ApiFetch>): string {
  return fetchImpl.mock.calls[0][0];
}

function getRequestInit(
  fetchImpl: jest.MockedFunction<ApiFetch>,
): RequestInit | undefined {
  return fetchImpl.mock.calls[0][1];
}

describe('fetchConversations', () => {
  test('parses an inbox page and requests the expected path', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        conversations: [createConversation({ item: itemContext })],
        pagination,
      }),
    );

    const page = await fetchConversations(fetchImpl, {
      status: 'inbox',
      page: 2,
    });

    expect(getRequestPath(fetchImpl)).toBe('/messages?status=inbox&page=2');
    expect(page.pagination).toEqual(pagination);
    expect(page.conversations).toEqual([
      {
        conversation_id: CONVERSATION_ID,
        other_user: otherUser,
        latest_message: {
          id: MESSAGE_ID,
          body: 'Is this still available?',
          timestamp: '2026-05-26T18:30:00+00:00',
          is_read: false,
          sender: otherUser,
          recipient: viewer,
          loan_extension_request: null,
        },
        unread_count: 2,
        is_archived: false,
        context: { kind: 'item', item: itemContext },
      },
    ]);
  });

  test('sends per_page and the archived status only when asked', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ conversations: [], pagination }),
    );

    await fetchConversations(fetchImpl, {
      status: 'archived',
      page: 1,
      perPage: 50,
    });

    expect(getRequestPath(fetchImpl)).toBe(
      '/messages?status=archived&page=1&per_page=50',
    );
  });

  test('sends the sort only when asked', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ conversations: [], pagination }),
    );

    await fetchConversations(fetchImpl, {
      status: 'inbox',
      page: 1,
      sort: 'name_asc',
      perPage: 20,
    });

    expect(getRequestPath(fetchImpl)).toBe(
      '/messages?status=inbox&page=1&sort=name_asc&per_page=20',
    );
  });

  test('forwards the abort signal', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const controller = new AbortController();

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ conversations: [], pagination }),
    );

    await fetchConversations(fetchImpl, {
      status: 'inbox',
      page: 1,
      signal: controller.signal,
    });

    expect(fetchImpl).toHaveBeenCalledWith('/messages?status=inbox&page=1', {
      signal: controller.signal,
    });
  });

  test('parses a request context row', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        conversations: [createConversation({ item_request: requestContext })],
        pagination,
      }),
    );

    const { conversations } = await fetchConversations(fetchImpl, {
      status: 'inbox',
      page: 1,
    });

    expect(conversations[0].context).toEqual({
      kind: 'request',
      request: requestContext,
    });
  });

  test('parses a circle context row', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        conversations: [createConversation({ circle: circleContext })],
        pagination,
      }),
    );

    const { conversations } = await fetchConversations(fetchImpl, {
      status: 'inbox',
      page: 1,
    });

    expect(conversations[0].context).toEqual({
      kind: 'circle',
      circle: circleContext,
    });
  });

  test('treats absent context keys like null ones', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const rowWithNulls = createConversation();
    const rowWithoutKeys = createConversation();

    delete rowWithoutKeys.item;
    delete rowWithoutKeys.item_request;
    delete rowWithoutKeys.circle;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        conversations: [rowWithNulls, rowWithoutKeys],
        pagination,
      }),
    );

    const { conversations } = await fetchConversations(fetchImpl, {
      status: 'inbox',
      page: 1,
    });

    expect(conversations[0].context).toEqual({ kind: 'none' });
    expect(conversations[1].context).toEqual({ kind: 'none' });
  });

  test('keeps a conversation whose other account was deleted', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        conversations: [createConversation({ other_user: null })],
        pagination,
      }),
    );

    const { conversations } = await fetchConversations(fetchImpl, {
      status: 'inbox',
      page: 1,
    });

    expect(conversations).toHaveLength(1);
    expect(conversations[0].other_user).toBeNull();
  });

  test('drops a relative context image url', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        conversations: [
          createConversation({
            item: { ...itemContext, image_url: '/static/img/default.png' },
          }),
        ],
        pagination,
      }),
    );

    const { conversations } = await fetchConversations(fetchImpl, {
      status: 'inbox',
      page: 1,
    });

    expect(conversations[0].context).toEqual({
      kind: 'item',
      item: { ...itemContext, image_url: null },
    });
  });

  test('rejects a row without a conversation id', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const row = createConversation();

    delete row.conversation_id;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ conversations: [row], pagination }),
    );

    await expect(
      fetchConversations(fetchImpl, { status: 'inbox', page: 1 }),
    ).rejects.toThrow('Invalid conversation payload.');
  });

  test('rejects a malformed latest message', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        conversations: [
          createConversation({
            latest_message: createMessage({ is_read: 'no' }),
          }),
        ],
        pagination,
      }),
    );

    await expect(
      fetchConversations(fetchImpl, { status: 'inbox', page: 1 }),
    ).rejects.toThrow('Invalid message payload.');
  });

  test('propagates a 403 as an ApiError', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        {
          error: {
            code: 'FORBIDDEN',
            message: 'You are not part of this conversation.',
            details: {},
          },
        },
        403,
      ),
    );

    const error = await fetchConversations(fetchImpl, {
      status: 'inbox',
      page: 1,
    }).catch((caught: unknown) => caught);

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.code).toBe('FORBIDDEN');
    expect(isApiError(error) && error.status).toBe(403);
  });
});

describe('fetchMessageThread', () => {
  test('parses a thread anchored on a message id', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse(createThread()));

    const thread = await fetchMessageThread(fetchImpl, MESSAGE_ID);

    expect(getRequestPath(fetchImpl)).toBe(`/messages/${MESSAGE_ID}`);
    expect(thread).toEqual({
      conversation_id: CONVERSATION_ID,
      other_user: otherUser,
      shared_circles: [circleContext],
      context: { kind: 'item', item: itemContext },
      active_loan: null,
      can_reply: true,
      has_unread_messages: true,
      messages: [
        {
          id: MESSAGE_ID,
          body: 'Is this still available?',
          timestamp: '2026-05-26T18:30:00+00:00',
          is_read: false,
          sender: otherUser,
          recipient: viewer,
          loan_extension_request: null,
        },
      ],
    });
  });

  test('reads can_reply when the backend sends it', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(createThread({ can_reply: false })),
    );

    const thread = await fetchMessageThread(fetchImpl, MESSAGE_ID);

    expect(thread.can_reply).toBe(false);
  });

  test('parses a message extension request', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        createThread({
          messages: [createMessage({ loan_extension_request: extension })],
        }),
      ),
    );

    const thread = await fetchMessageThread(fetchImpl, MESSAGE_ID);

    expect(thread.messages[0].loan_extension_request).toEqual(extension);
  });

  test('rejects a malformed message extension request', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        createThread({
          messages: [createMessage({ loan_extension_request: { id: 1 } })],
        }),
      ),
    );

    await expect(fetchMessageThread(fetchImpl, MESSAGE_ID)).rejects.toThrow(
      'Invalid message payload.',
    );
  });

  test('parses an active loan', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        createThread({
          active_loan: {
            id: LOAN_ID,
            start_date: '2026-06-01',
            end_date: '2026-06-08',
            status: 'pending',
            borrower: otherUser,
          },
        }),
      ),
    );

    const thread = await fetchMessageThread(fetchImpl, MESSAGE_ID);

    expect(thread.active_loan).toEqual({
      id: LOAN_ID,
      start_date: '2026-06-01',
      end_date: '2026-06-08',
      status: 'pending',
      borrower: otherUser,
      pending_extension_request: null,
    });
  });

  test('parses an active loan with a pending extension', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        createThread({
          active_loan: {
            id: LOAN_ID,
            start_date: '2026-06-01',
            end_date: '2026-06-08',
            status: 'approved',
            borrower: otherUser,
            pending_extension_request: extension,
          },
        }),
      ),
    );

    const thread = await fetchMessageThread(fetchImpl, MESSAGE_ID);

    expect(thread.active_loan?.status).toBe('approved');
    expect(thread.active_loan?.pending_extension_request).toEqual(extension);
  });

  test('rejects a malformed active loan extension', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        createThread({
          active_loan: {
            id: LOAN_ID,
            start_date: '2026-06-01',
            end_date: '2026-06-08',
            status: 'approved',
            borrower: otherUser,
            pending_extension_request: { status: 'pending' },
          },
        }),
      ),
    );

    await expect(fetchMessageThread(fetchImpl, MESSAGE_ID)).rejects.toThrow(
      'Invalid conversation thread payload.',
    );
  });

  test('treats an absent active loan like a null one', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const thread = createThread();

    delete thread.active_loan;

    fetchImpl.mockResolvedValueOnce(createMockResponse(thread));

    const parsed = await fetchMessageThread(fetchImpl, MESSAGE_ID);

    expect(parsed.active_loan).toBeNull();
  });

  test('forwards the abort signal', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const controller = new AbortController();

    fetchImpl.mockResolvedValueOnce(createMockResponse(createThread()));

    await fetchMessageThread(fetchImpl, MESSAGE_ID, {
      signal: controller.signal,
    });

    expect(fetchImpl).toHaveBeenCalledWith(`/messages/${MESSAGE_ID}`, {
      signal: controller.signal,
    });
  });

  test('rejects a thread whose messages are not an array', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(createThread({ messages: null })),
    );

    await expect(fetchMessageThread(fetchImpl, MESSAGE_ID)).rejects.toThrow(
      'Invalid conversation thread payload.',
    );
  });

  test('propagates a 404 as an ApiError', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        {
          error: {
            code: 'NOT_FOUND',
            message: 'Conversation not found.',
            details: {},
          },
        },
        404,
      ),
    );

    const error = await fetchMessageThread(fetchImpl, MESSAGE_ID).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.code).toBe('NOT_FOUND');
    expect(isApiError(error) && error.status).toBe(404);
  });
});

describe('replyToMessage', () => {
  test('posts the body as JSON and parses the created message', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const reply = createMessage({
      id: 'c9999999-9999-4999-8999-999999999999',
      body: 'Yes, it is.',
      is_read: true,
      sender: viewer,
      recipient: otherUser,
    });

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ message: reply }, 201),
    );

    const message = await replyToMessage(fetchImpl, MESSAGE_ID, 'Yes, it is.');
    const init = getRequestInit(fetchImpl);

    expect(getRequestPath(fetchImpl)).toBe(`/messages/${MESSAGE_ID}/reply`);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ body: 'Yes, it is.' }));
    expect(init?.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
    expect(message.body).toBe('Yes, it is.');
    expect(message.sender.full_name).toBe('Ada Example');
    expect(message.recipient.full_name).toBe('Morgan Member');
  });

  test('surfaces a 422 with its field details', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid request.',
            details: { body: ['Length must be between 1 and 1000.'] },
          },
        },
        422,
      ),
    );

    const error = await replyToMessage(fetchImpl, MESSAGE_ID, '').catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.code).toBe('VALIDATION_ERROR');
    expect(isApiError(error) && error.details).toEqual({
      body: ['Length must be between 1 and 1000.'],
    });
  });

  test('rejects a reply response without a message', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({}, 201));

    await expect(replyToMessage(fetchImpl, MESSAGE_ID, 'Hi')).rejects.toThrow(
      'Invalid message payload.',
    );
  });
});

describe('markThreadRead', () => {
  test('posts without a body and parses the read state', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ has_unread_messages: false }),
    );

    const result = await markThreadRead(fetchImpl, MESSAGE_ID);

    expect(fetchImpl).toHaveBeenCalledWith(
      `/messages/${MESSAGE_ID}/mark-read`,
      { method: 'POST' },
    );
    expect(getRequestInit(fetchImpl)?.body).toBeUndefined();
    expect(result).toEqual({ has_unread_messages: false });
  });

  test('rejects a mark-read response missing the read state', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({}));

    await expect(markThreadRead(fetchImpl, MESSAGE_ID)).rejects.toThrow(
      'Invalid mark-read payload.',
    );
  });

  test('propagates a 403 as an ApiError', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        {
          error: {
            code: 'FORBIDDEN',
            message: 'You are not part of this conversation.',
            details: {},
          },
        },
        403,
      ),
    );

    const error = await markThreadRead(fetchImpl, MESSAGE_ID).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.status).toBe(403);
  });
});

describe('fetchUnreadCount', () => {
  test('gets the unread count', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({ unread_count: 4 }));

    await expect(fetchUnreadCount(fetchImpl)).resolves.toBe(4);
    expect(fetchImpl).toHaveBeenCalledWith('/messages/unread-count', {
      signal: undefined,
    });
  });

  test('rejects a response without a numeric count', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({ unread_count: '4' }));

    await expect(fetchUnreadCount(fetchImpl)).rejects.toThrow(
      'Invalid unread-count payload.',
    );
  });
});

describe('startConversation', () => {
  test('posts a request conversation and parses the created message', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        { message: createMessage({ sender: viewer, recipient: otherUser }) },
        201,
      ),
    );

    const message = await startConversation(
      fetchImpl,
      { requestId: REQUEST_ID },
      'I can help.',
    );
    const init = getRequestInit(fetchImpl);

    expect(getRequestPath(fetchImpl)).toBe('/messages');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(
      JSON.stringify({ request_id: REQUEST_ID, body: 'I can help.' }),
    );
    expect(message.id).toBe(MESSAGE_ID);
  });

  test('sends item_id for an item conversation', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ message: createMessage() }, 201),
    );

    await startConversation(fetchImpl, { itemId: ITEM_ID }, 'Still free?');

    expect(getRequestInit(fetchImpl)?.body).toBe(
      JSON.stringify({ item_id: ITEM_ID, body: 'Still free?' }),
    );
  });
});

describe('conversation archive actions', () => {
  test.each([
    ['archiveConversation', archiveConversation, 'archive'],
    ['unarchiveConversation', unarchiveConversation, 'unarchive'],
  ] as const)('%s posts without a body', async (_name, action, suffix) => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ is_archived: suffix === 'archive' }),
    );

    await expect(action(fetchImpl, CONVERSATION_ID)).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledWith(
      `/conversations/${CONVERSATION_ID}/${suffix}`,
      { method: 'POST' },
    );
  });

  test('encodes the conversation id', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({ is_archived: true }));

    await archiveConversation(fetchImpl, 'a/b');

    expect(getRequestPath(fetchImpl)).toBe('/conversations/a%2Fb/archive');
  });

  test('rejects a response that is not an object', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse(null));

    await expect(
      unarchiveConversation(fetchImpl, CONVERSATION_ID),
    ).rejects.toThrow('Invalid conversation action payload.');
  });
});

describe('bulk conversation actions', () => {
  test.each([
    ['bulkArchive', bulkArchive, 'bulk-archive', { archived: 2 }],
    ['bulkUnarchive', bulkUnarchive, 'bulk-unarchive', { unarchived: 2 }],
    ['bulkMarkRead', bulkMarkRead, 'bulk-mark-read', { marked: 2 }],
  ] as const)(
    '%s posts the ids as JSON',
    async (_name, action, path, count) => {
      const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

      fetchImpl.mockResolvedValueOnce(createMockResponse(count));

      await expect(
        action(fetchImpl, [CONVERSATION_ID, MESSAGE_ID]),
      ).resolves.toBeUndefined();

      const init = getRequestInit(fetchImpl);

      expect(getRequestPath(fetchImpl)).toBe(`/conversations/${path}`);
      expect(init?.method).toBe('POST');
      expect(init?.body).toBe(
        JSON.stringify({ conversation_ids: [CONVERSATION_ID, MESSAGE_ID] }),
      );
    },
  );

  test('rejects a bulk response that is not an object', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse(null));

    await expect(bulkArchive(fetchImpl, [CONVERSATION_ID])).rejects.toThrow(
      'Invalid conversation action payload.',
    );
  });

  test('bulkMarkUnread posts the ids and parses the count', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({ marked: 1 }));

    const result = await bulkMarkUnread(fetchImpl, [CONVERSATION_ID]);
    const init = getRequestInit(fetchImpl);

    expect(getRequestPath(fetchImpl)).toBe('/conversations/bulk-mark-unread');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(
      JSON.stringify({ conversation_ids: [CONVERSATION_ID] }),
    );
    expect(result).toEqual({ marked: 1 });
  });

  // Backends that predate the standardized responses also send `status`.
  test('bulkMarkUnread accepts the older response with a status field', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ status: 'ok', marked: 1 }),
    );

    await expect(bulkMarkUnread(fetchImpl, [CONVERSATION_ID])).resolves.toEqual(
      { marked: 1 },
    );
  });

  test('bulkMarkUnread rejects a non-numeric count', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({ marked: '1' }));

    await expect(bulkMarkUnread(fetchImpl, [CONVERSATION_ID])).rejects.toThrow(
      'Invalid mark-unread payload.',
    );
  });
});

describe('markAllRead', () => {
  test('posts the folder as a query parameter without a body', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({ marked: 3 }));

    await expect(markAllRead(fetchImpl, 'archived')).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledWith(
      '/conversations/mark-all-read?status=archived',
      { method: 'POST' },
    );
  });

  test('rejects a response that is not an object', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse(null));

    await expect(markAllRead(fetchImpl, 'inbox')).rejects.toThrow(
      'Invalid conversation action payload.',
    );
  });
});
