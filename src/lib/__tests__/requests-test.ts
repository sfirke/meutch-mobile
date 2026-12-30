import type { ApiFetch } from '../api';
import { getRequestBody } from '../../test-utils/renderWithProviders';
import {
  canDeleteRequest,
  canEditRequest,
  canFulfillRequest,
  canOfferItem,
  createRequest as postRequest,
  deleteRequest,
  describeRequestStatus,
  fetchMyRequests,
  fetchRequestDetail,
  fetchRespondDraft,
  formatFulfilledDate,
  formatRequestDate,
  fulfillRequest,
  isRequestExpired,
  isRequestOwner,
  parseRequestDetailResponse,
  parseRequestListPage,
  parseRequestSummary,
  parseRespondDraft,
  REQUEST_FIELDS,
  requestCalendarDate,
  requestExpiryBounds,
  respondToRequest,
  SEEKING_LABELS,
  toRequestPayload,
  updateRequest,
  VISIBILITY_LABELS,
  type RequestWriteInput,
} from '../requests';

function createMockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn(async () => body),
    clone: jest.fn(() => createMockResponse(body, status)),
  } as unknown as Response;
}

const REQUEST_ID = 'b2222222-2222-4222-8222-222222222222';
const MESSAGE_ID = 'c3333333-3333-4333-8333-333333333333';

const requester = {
  id: 'a1111111-1111-4111-8111-111111111111',
  first_name: 'Ada',
  last_name: 'Example',
  full_name: 'Ada Example',
  profile_image_url: null,
  profile_viewable: false,
};

function createRequest(overrides?: Record<string, unknown>) {
  return {
    id: REQUEST_ID,
    title: 'Extension ladder',
    description: null,
    seeking: 'either',
    visibility: 'circles',
    status: 'open',
    expires_at: '2026-06-15T00:00:00',
    fulfilled_at: null,
    created_at: '2026-05-26T18:30:00+00:00',
    updated_at: '2026-05-26T18:30:00+00:00',
    user: requester,
    distance: null,
    ...overrides,
  };
}

describe('parseRequestSummary', () => {
  test('parses a request payload', () => {
    expect(parseRequestSummary(createRequest())).toEqual({
      id: REQUEST_ID,
      title: 'Extension ladder',
      description: null,
      seeking: 'either',
      visibility: 'circles',
      status: 'open',
      expires_at: '2026-06-15T00:00:00',
      fulfilled_at: null,
      created_at: '2026-05-26T18:30:00+00:00',
      user: requester,
      distance: null,
    });
  });

  test('parses a summary without a distance key', () => {
    const { distance: _distance, ...withoutDistance } = createRequest();

    expect(parseRequestSummary(withoutDistance).distance).toBeNull();
  });

  test('maps unknown enum values to null instead of failing', () => {
    const request = parseRequestSummary(
      createRequest({ seeking: 'swap', visibility: 'secret', status: 'x' }),
    );

    expect(request.seeking).toBeNull();
    expect(request.visibility).toBeNull();
    expect(request.status).toBeNull();
  });

  test('rejects a payload missing its title', () => {
    expect(() => parseRequestSummary(createRequest({ title: '' }))).toThrow(
      'Invalid request payload.',
    );
  });
});

describe('parseRequestDetailResponse', () => {
  test('parses the owner conversations', () => {
    const response = parseRequestDetailResponse({
      request: createRequest(),
      conversations: [
        {
          other_user: requester,
          latest_message: {
            id: MESSAGE_ID,
            body: 'I have one.',
            timestamp: '2026-05-27T10:00:00+00:00',
            is_read: false,
          },
        },
      ],
    });

    expect(response.conversations).toEqual([
      {
        other_user: requester,
        latest_message: {
          id: MESSAGE_ID,
          body: 'I have one.',
          timestamp: '2026-05-27T10:00:00+00:00',
          is_read: false,
        },
      },
    ]);
  });

  test('rejects a conversation without a latest message', () => {
    expect(() =>
      parseRequestDetailResponse({
        request: createRequest(),
        conversations: [{ other_user: requester }],
      }),
    ).toThrow('Invalid request detail payload.');
  });
});

describe('fetchRequestDetail', () => {
  test('requests the detail path and parses the response', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ request: createRequest(), conversations: [] }),
    );

    const response = await fetchRequestDetail(fetchImpl, REQUEST_ID);

    expect(fetchImpl.mock.calls[0][0]).toBe(`/requests/${REQUEST_ID}`);
    expect(response.request.title).toBe('Extension ladder');
    expect(response.conversations).toEqual([]);
  });
});

describe('isRequestExpired', () => {
  const request = parseRequestSummary(createRequest());

  test('stays open through the whole expiration day, in UTC', () => {
    expect(isRequestExpired(request, new Date('2026-06-15T23:59:00Z'))).toBe(
      false,
    );
  });

  test('expires the day after', () => {
    expect(isRequestExpired(request, new Date('2026-06-16T00:00:00Z'))).toBe(
      true,
    );
  });
});

describe('formatRequestDate', () => {
  test('formats the leading calendar date without shifting time zones', () => {
    expect(formatRequestDate('2026-06-15T00:00:00')).toBe('Jun 15, 2026');
    expect(formatRequestDate('2026-06-02T23:30:00-05:00')).toBe('Jun 2, 2026');
  });

  test('returns null for an unparseable value', () => {
    expect(formatRequestDate('soon')).toBeNull();
  });
});

describe('formatFulfilledDate', () => {
  test.each([0, 23])('uses the local day at %i:30', (hour) => {
    const fulfilledAt = new Date(2026, 5, 2, hour, 30).toISOString();

    expect(formatFulfilledDate(fulfilledAt)).toBe('Jun 2, 2026');
  });

  test('returns null for an unparseable value', () => {
    expect(formatFulfilledDate('soon')).toBeNull();
  });
});

const pagination = {
  page: 1,
  per_page: 12,
  total: 2,
  pages: 1,
  has_next: false,
  has_prev: false,
};

const SECOND_REQUEST_ID = 'b2222222-2222-4222-8222-222222222223';

describe('parseRequestListPage', () => {
  test('parses requests and pagination', () => {
    const page = parseRequestListPage({
      requests: [
        createRequest(),
        createRequest({ id: SECOND_REQUEST_ID, title: 'Tile saw' }),
      ],
      pagination,
    });

    expect(page.requests.map((request) => request.title)).toEqual([
      'Extension ladder',
      'Tile saw',
    ]);
    expect(page.pagination).toEqual(pagination);
  });

  test('rejects a malformed page', () => {
    expect(() => parseRequestListPage({ pagination })).toThrow(
      'Invalid request list payload.',
    );
    expect(() =>
      parseRequestListPage({
        requests: [createRequest({ title: '' })],
        pagination,
      }),
    ).toThrow('Invalid request payload.');
  });
});

describe('fetchMyRequests', () => {
  function mockFetch(): jest.MockedFunction<ApiFetch> {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ requests: [createRequest()], pagination }),
    );

    return fetchImpl;
  }

  test.each(['active', 'fulfilled'] as const)(
    'requests the %s path',
    async (status) => {
      const fetchImpl = mockFetch();
      const page = await fetchMyRequests(fetchImpl, { status, page: 2 });

      expect(fetchImpl.mock.calls[0][0]).toBe(
        `/me/requests?status=${status}&page=2`,
      );
      expect(page.requests).toHaveLength(1);
    },
  );

  test('includes per_page when given', async () => {
    const fetchImpl = mockFetch();

    await fetchMyRequests(fetchImpl, {
      status: 'active',
      page: 1,
      perPage: 5,
    });

    expect(fetchImpl.mock.calls[0][0]).toBe(
      '/me/requests?status=active&page=1&per_page=5',
    );
  });

  test('forwards the abort signal', async () => {
    const fetchImpl = mockFetch();
    const { signal } = new AbortController();

    await fetchMyRequests(fetchImpl, { status: 'active', page: 1, signal });

    expect(fetchImpl.mock.calls[0][1]?.signal).toBe(signal);
  });

  test('rejects a non-2xx response', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({}, 500));

    await expect(
      fetchMyRequests(fetchImpl, { status: 'active', page: 1 }),
    ).rejects.toBeDefined();
  });
});

describe('describeRequestStatus', () => {
  const now = new Date('2026-06-16T12:00:00Z');

  test('reports a fulfilled request as fulfilled even when past expiry', () => {
    const request = parseRequestSummary(createRequest({ status: 'fulfilled' }));

    expect(describeRequestStatus(request, now)).toBe('fulfilled');
  });

  test('reports an open request past its expiry as expired', () => {
    const request = parseRequestSummary(createRequest());

    expect(describeRequestStatus(request, now)).toBe('expired');
  });

  test('reports an unexpired open request as open', () => {
    const request = parseRequestSummary(createRequest());

    expect(
      describeRequestStatus(request, new Date('2026-06-15T12:00:00Z')),
    ).toBe('open');
  });
});

describe('request labels', () => {
  test('label every seeking and visibility value', () => {
    expect(SEEKING_LABELS).toEqual({
      loan: 'Seeking a loan',
      giveaway: 'Seeking a giveaway',
      either: 'Loan or giveaway',
    });
    expect(VISIBILITY_LABELS).toEqual({
      public: 'Public',
      circles: 'Circles only',
    });
  });
});

// An id with reserved characters proves every path segment is encoded.
const AWKWARD_ID = 'req/1 ?#';
const AWKWARD_ITEM_ID = 'item/2 &';
const ITEM_ID = 'd4444444-4444-4444-8444-444444444444';

const writeInput: RequestWriteInput = {
  title: '  Extension ladder  ',
  description: '  Needs to reach a second-floor gutter.  ',
  expires_at: '2026-07-01',
  seeking: 'loan',
  visibility: 'public',
};

const expectedPayload = {
  title: 'Extension ladder',
  description: 'Needs to reach a second-floor gutter.',
  expires_at: '2026-07-01',
  seeking: 'loan',
  visibility: 'public',
};

function mockFetchOnce(
  body: unknown,
  status = 200,
): jest.MockedFunction<ApiFetch> {
  const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

  fetchImpl.mockResolvedValueOnce(createMockResponse(body, status));

  return fetchImpl;
}

function headersOf(init: RequestInit | undefined): Record<string, string> {
  return Object.fromEntries(new Headers(init?.headers).entries());
}

describe('toRequestPayload', () => {
  test('trims the text fields and keeps exactly the write keys, in order', () => {
    const payload = toRequestPayload({
      ...writeInput,
      // Extra keys a caller might pass along must never reach the server.
      ...({ id: REQUEST_ID, status: 'open' } as object),
    });

    expect(payload).toEqual(expectedPayload);
    expect(Object.keys(payload)).toEqual([...REQUEST_FIELDS]);
  });

  test.each(['', '   ', '\n\t'])(
    'sends a blank description (%p) as null',
    (description) => {
      expect(toRequestPayload({ ...writeInput, description }).description).toBe(
        null,
      );
    },
  );

  test('keeps a null description null', () => {
    expect(
      toRequestPayload({ ...writeInput, description: null }).description,
    ).toBeNull();
  });
});

describe('requestExpiryBounds', () => {
  test('runs from today to six months out, defaulting to 30 days', () => {
    expect(requestExpiryBounds('2026-06-03')).toEqual({
      min: '2026-06-03',
      max: '2026-12-03',
      defaultValue: '2026-07-03',
    });
  });

  test('clamps the maximum to the end of a short month', () => {
    expect(requestExpiryBounds('2026-08-31')).toEqual({
      min: '2026-08-31',
      max: '2027-02-28',
      defaultValue: '2026-09-30',
    });
  });
});

describe('requestCalendarDate', () => {
  test('reads the leading date of expires_at', () => {
    expect(requestCalendarDate(parseRequestSummary(createRequest()))).toBe(
      '2026-06-15',
    );
  });

  test('returns null for an unparseable expires_at', () => {
    expect(
      requestCalendarDate(
        parseRequestSummary(createRequest({ expires_at: 'soon' })),
      ),
    ).toBeNull();
  });
});

describe('createRequest', () => {
  test('posts the trimmed payload as JSON and parses the request', async () => {
    const fetchImpl = mockFetchOnce({ request: createRequest() }, 201);

    const request = await postRequest(fetchImpl, writeInput);
    const [path, init] = fetchImpl.mock.calls[0];

    expect(path).toBe('/requests');
    expect(init?.method).toBe('POST');
    expect(getRequestBody(init)).toEqual(expectedPayload);
    expect(headersOf(init)).toMatchObject({
      accept: 'application/json',
      'content-type': 'application/json',
    });
    expect(request.id).toBe(REQUEST_ID);
  });

  test('rejects a malformed response', async () => {
    await expect(
      postRequest(mockFetchOnce({ request: { id: REQUEST_ID } }), writeInput),
    ).rejects.toThrow('Invalid request payload.');
    await expect(postRequest(mockFetchOnce(null), writeInput)).rejects.toThrow(
      'Invalid request payload.',
    );
  });

  test('rejects a non-2xx response', async () => {
    await expect(
      postRequest(mockFetchOnce({}, 422), writeInput),
    ).rejects.toBeDefined();
  });
});

describe('updateRequest', () => {
  test('patches the encoded path with the full payload', async () => {
    const fetchImpl = mockFetchOnce({ request: createRequest() });

    const request = await updateRequest(fetchImpl, AWKWARD_ID, writeInput);
    const [path, init] = fetchImpl.mock.calls[0];

    expect(path).toBe(`/requests/${encodeURIComponent(AWKWARD_ID)}`);
    expect(init?.method).toBe('PATCH');
    expect(getRequestBody(init)).toEqual(expectedPayload);
    expect(request.title).toBe('Extension ladder');
  });

  test('rejects a malformed response', async () => {
    await expect(
      updateRequest(mockFetchOnce({}), REQUEST_ID, writeInput),
    ).rejects.toThrow('Invalid request payload.');
  });
});

describe('deleteRequest', () => {
  test('deletes the encoded path and parses the status', async () => {
    const fetchImpl = mockFetchOnce({
      request: { id: REQUEST_ID, status: 'deleted' },
    });

    const result = await deleteRequest(fetchImpl, AWKWARD_ID);
    const [path, init] = fetchImpl.mock.calls[0];

    expect(path).toBe(`/requests/${encodeURIComponent(AWKWARD_ID)}`);
    expect(init?.method).toBe('DELETE');
    expect(init?.body).toBeUndefined();
    expect(headersOf(init)).toEqual({ accept: 'application/json' });
    expect(result).toEqual({ id: REQUEST_ID, status: 'deleted' });
  });

  test.each([
    ['no request', {}],
    ['a missing status', { request: { id: REQUEST_ID } }],
    ['an empty id', { request: { id: '', status: 'deleted' } }],
    ['a non-object body', 'deleted'],
  ])('rejects a response with %s', async (_label, body) => {
    await expect(
      deleteRequest(mockFetchOnce(body), REQUEST_ID),
    ).rejects.toThrow('Invalid request status payload.');
  });
});

describe('fulfillRequest', () => {
  test('posts to the encoded fulfill path without a body', async () => {
    const fetchImpl = mockFetchOnce({
      request: { id: REQUEST_ID, status: 'fulfilled' },
    });

    const result = await fulfillRequest(fetchImpl, AWKWARD_ID);
    const [path, init] = fetchImpl.mock.calls[0];

    expect(path).toBe(`/requests/${encodeURIComponent(AWKWARD_ID)}/fulfill`);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
    expect(headersOf(init)).toEqual({ accept: 'application/json' });
    expect(result).toEqual({ id: REQUEST_ID, status: 'fulfilled' });
  });

  test('rejects a malformed response', async () => {
    await expect(
      fulfillRequest(
        mockFetchOnce({ request: { status: 'fulfilled' } }),
        REQUEST_ID,
      ),
    ).rejects.toThrow('Invalid request status payload.');
  });
});

const draft = {
  suggested_body: 'I have a ladder you could borrow.',
  seeking_mismatch: null,
  visibility_gap: 'Only your circles can see this item.',
};

describe('parseRespondDraft', () => {
  test('parses a draft', () => {
    expect(parseRespondDraft(draft)).toEqual(draft);
  });

  test('treats missing notes as null', () => {
    expect(parseRespondDraft({ suggested_body: 'Hello' })).toEqual({
      suggested_body: 'Hello',
      seeking_mismatch: null,
      visibility_gap: null,
    });
  });

  test.each([
    ['a non-object', null],
    ['a missing body', { seeking_mismatch: null, visibility_gap: null }],
    ['a non-string note', { ...draft, seeking_mismatch: 3 }],
  ])('rejects %s', (_label, value) => {
    expect(() => parseRespondDraft(value)).toThrow(
      'Invalid respond draft payload.',
    );
  });
});

describe('fetchRespondDraft', () => {
  test('gets the encoded draft path', async () => {
    const fetchImpl = mockFetchOnce(draft);

    const result = await fetchRespondDraft(
      fetchImpl,
      AWKWARD_ID,
      AWKWARD_ITEM_ID,
    );
    const [path, init] = fetchImpl.mock.calls[0];

    expect(path).toBe(
      `/requests/${encodeURIComponent(AWKWARD_ID)}/respond/${encodeURIComponent(AWKWARD_ITEM_ID)}`,
    );
    expect(init?.method ?? 'GET').toBe('GET');
    expect(result).toEqual(draft);
  });
});

describe('respondToRequest', () => {
  const message = {
    id: MESSAGE_ID,
    body: 'I have a ladder you could borrow.',
    timestamp: '2026-06-04T10:00:00+00:00',
    is_read: false,
    sender: requester,
    recipient: { ...requester, id: 'e5555555-5555-4555-8555-555555555555' },
    loan_extension_request: null,
  };

  test('posts the body as JSON to the encoded path', async () => {
    const fetchImpl = mockFetchOnce({ message }, 201);

    const result = await respondToRequest(
      fetchImpl,
      AWKWARD_ID,
      AWKWARD_ITEM_ID,
      'I have a ladder you could borrow.',
    );
    const [path, init] = fetchImpl.mock.calls[0];

    expect(path).toBe(
      `/requests/${encodeURIComponent(AWKWARD_ID)}/respond/${encodeURIComponent(AWKWARD_ITEM_ID)}`,
    );
    expect(init?.method).toBe('POST');
    expect(getRequestBody(init)).toEqual({
      body: 'I have a ladder you could borrow.',
    });
    expect(result.id).toBe(MESSAGE_ID);
  });

  test('rejects a malformed response', async () => {
    await expect(
      respondToRequest(mockFetchOnce(null), REQUEST_ID, ITEM_ID, 'Hi'),
    ).rejects.toThrow('Invalid respond payload.');
    await expect(
      respondToRequest(mockFetchOnce({}), REQUEST_ID, ITEM_ID, 'Hi'),
    ).rejects.toThrow('Invalid message payload.');
  });
});

describe('request permissions', () => {
  const OWNER_ID = requester.id;
  const OTHER_ID = 'f6666666-6666-4666-8666-666666666666';
  // Before the 2026-06-15 expiry, and the day after it.
  const BEFORE_EXPIRY = new Date('2026-06-10T12:00:00Z');
  const AFTER_EXPIRY = new Date('2026-06-16T12:00:00Z');

  const open = parseRequestSummary(createRequest());
  const fulfilled = parseRequestSummary(createRequest({ status: 'fulfilled' }));
  // The parser keeps only open and fulfilled, so a deleted status is null.
  const deleted = parseRequestSummary(createRequest({ status: 'deleted' }));
  const unknown = parseRequestSummary(createRequest({ status: null }));

  test('the parser maps a deleted status to null', () => {
    expect(deleted.status).toBeNull();
  });

  describe('isRequestOwner', () => {
    test('matches the requester id', () => {
      expect(isRequestOwner(open, OWNER_ID)).toBe(true);
      expect(isRequestOwner(open, OTHER_ID)).toBe(false);
    });

    test.each([null, undefined, ''])('is false for a %p viewer', (viewer) => {
      expect(isRequestOwner(open, viewer)).toBe(false);
    });
  });

  describe('canEditRequest', () => {
    test('lets the owner edit an open request, even once expired', () => {
      expect(canEditRequest(open, OWNER_ID)).toBe(true);
      // Expiry is not an input: editing is how the date is extended.
      expect(isRequestExpired(open, AFTER_EXPIRY)).toBe(true);
    });

    test('refuses a non-owner', () => {
      expect(canEditRequest(open, OTHER_ID)).toBe(false);
      expect(canEditRequest(open, null)).toBe(false);
    });

    test.each([
      ['fulfilled', fulfilled],
      ['deleted', deleted],
      ['unknown', unknown],
    ])('refuses a %s request', (_label, request) => {
      expect(canEditRequest(request, OWNER_ID)).toBe(false);
    });
  });

  describe('canFulfillRequest', () => {
    test('lets the owner mark an open request found', () => {
      expect(canFulfillRequest(open, OWNER_ID)).toBe(true);
    });

    test('refuses a non-owner', () => {
      expect(canFulfillRequest(open, OTHER_ID)).toBe(false);
    });

    test.each([
      ['fulfilled', fulfilled],
      ['deleted', deleted],
      ['unknown', unknown],
    ])('refuses a %s request', (_label, request) => {
      expect(canFulfillRequest(request, OWNER_ID)).toBe(false);
    });
  });

  describe('canDeleteRequest', () => {
    test.each([
      ['open', open],
      ['fulfilled', fulfilled],
      ['unknown', unknown],
    ])('lets the owner delete a %s request', (_label, request) => {
      expect(canDeleteRequest(request, OWNER_ID)).toBe(true);
    });

    test('refuses a non-owner', () => {
      expect(canDeleteRequest(open, OTHER_ID)).toBe(false);
      expect(canDeleteRequest(open, undefined)).toBe(false);
    });
  });

  describe('canOfferItem', () => {
    test('lets a non-owner offer on an open, unexpired request', () => {
      expect(canOfferItem(open, OTHER_ID, BEFORE_EXPIRY)).toBe(true);
    });

    test('lets a signed-out viewer through; the server decides', () => {
      expect(canOfferItem(open, null, BEFORE_EXPIRY)).toBe(true);
    });

    test('refuses the owner', () => {
      expect(canOfferItem(open, OWNER_ID, BEFORE_EXPIRY)).toBe(false);
    });

    test('refuses an expired request', () => {
      expect(canOfferItem(open, OTHER_ID, AFTER_EXPIRY)).toBe(false);
    });

    test.each([
      ['fulfilled', fulfilled],
      ['deleted', deleted],
      ['unknown', unknown],
    ])('refuses a %s request', (_label, request) => {
      expect(canOfferItem(request, OTHER_ID, BEFORE_EXPIRY)).toBe(false);
    });
  });
});
