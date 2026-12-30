import type { ApiFetch } from '../api';
import { isApiError } from '../api';
import {
  cancelJoinRequest,
  fetchAllMyCircles,
  fetchCircleDetail,
  fetchCircleJoinRequests,
  fetchCircleRecommendations,
  fetchCircles,
  fetchHasCircles,
  joinCircle,
  normalizeRecommendationLimit,
  parseCircleJoinRequestPage,
  parseCircleRecommendationsResponse,
} from '../circles';

function createMockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn(async () => body),
    clone: jest.fn(() => createMockResponse(body, status)),
  } as unknown as Response;
}

function createPagination(total: number) {
  return {
    page: 1,
    per_page: 1,
    total,
    pages: total,
    has_next: total > 1,
    has_prev: false,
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

const CIRCLE_ID = 'c1111111-1111-4111-8111-111111111111';
const MEMBER_ID = 'a2222222-2222-4222-8222-222222222222';

const member = {
  id: MEMBER_ID,
  first_name: 'Ada',
  last_name: 'Example',
  full_name: 'Ada Example',
  profile_image_url: null,
  profile_viewable: false,
};

const circlesPagination = {
  page: 1,
  per_page: 12,
  total: 1,
  pages: 1,
  has_next: false,
  has_prev: false,
};

function createCircleSummary(overrides?: Record<string, unknown>) {
  return {
    id: CIRCLE_ID,
    name: 'Oak Street Tools',
    description: 'Neighborhood tool share.',
    circle_type: 'open',
    is_regional: false,
    regional_radius_miles: null,
    created_at: '2026-01-10T12:00:00+00:00',
    image_url: 'https://cdn.example.test/img/circle.jpg',
    requires_join_approval: false,
    member_count: 5,
    is_member: false,
    is_admin: false,
    has_pending_join_request: false,
    pending_join_request_count: 0,
    // Still sent for older app versions; this client ignores it.
    distance_miles: 1,
    distance: '1-2 mi',
    ...overrides,
  };
}

describe('fetchHasCircles', () => {
  test('returns true when the member has at least one circle', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circles: [
          { id: 'a1111111-1111-4111-8111-111111111111', name: 'Maple Street' },
        ],
        pagination: createPagination(4),
      }),
    );

    await expect(fetchHasCircles(fetchImpl)).resolves.toBe(true);
    expect(fetchImpl.mock.calls[0][0]).toBe(
      '/circles?membership=mine&per_page=1',
    );
  });

  test('returns false when the member has no circles', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ circles: [], pagination: createPagination(0) }),
    );

    await expect(fetchHasCircles(fetchImpl)).resolves.toBe(false);
  });

  test('forwards the abort signal', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const controller = new AbortController();

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ circles: [], pagination: createPagination(0) }),
    );

    await fetchHasCircles(fetchImpl, { signal: controller.signal });

    expect(fetchImpl).toHaveBeenCalledWith(
      '/circles?membership=mine&per_page=1',
      { signal: controller.signal },
    );
  });

  test('rejects a payload without pagination', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({ circles: [] }));

    await expect(fetchHasCircles(fetchImpl)).rejects.toThrow(
      'Invalid pagination payload.',
    );
  });

  test('propagates an ApiError', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid query parameters.',
            details: {},
          },
        },
        422,
      ),
    );

    const error = await fetchHasCircles(fetchImpl).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.code).toBe('VALIDATION_ERROR');
    expect(isApiError(error) && error.status).toBe(422);
  });
});

describe('fetchCircles', () => {
  test('parses a circle page and requests the expected path', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circles: [createCircleSummary()],
        pagination: circlesPagination,
      }),
    );

    const page = await fetchCircles(fetchImpl, {
      membership: 'discoverable',
      q: 'oak',
      page: 1,
    });

    expect(getRequestPath(fetchImpl)).toBe(
      '/circles?membership=discoverable&page=1&q=oak',
    );
    expect(page.pagination).toEqual(circlesPagination);
    expect(page.circles).toEqual([
      {
        id: CIRCLE_ID,
        name: 'Oak Street Tools',
        description: 'Neighborhood tool share.',
        circle_type: 'open',
        is_regional: false,
        regional_radius_miles: null,
        created_at: '2026-01-10T12:00:00+00:00',
        image_url: 'https://cdn.example.test/img/circle.jpg',
        requires_join_approval: false,
        member_count: 5,
        is_member: false,
        is_admin: false,
        has_pending_join_request: false,
        pending_join_request_count: 0,
        distance: '1-2 mi',
      },
    ]);
  });

  test('omits a blank search query', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ circles: [], pagination: circlesPagination }),
    );

    await fetchCircles(fetchImpl, { membership: 'mine', q: '   ', page: 1 });

    expect(getRequestPath(fetchImpl)).toBe('/circles?membership=mine&page=1');
  });

  test('sends per_page only when given', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ circles: [], pagination: circlesPagination }),
    );

    await fetchCircles(fetchImpl, {
      membership: 'discoverable',
      page: 2,
      perPage: 20,
    });

    expect(getRequestPath(fetchImpl)).toBe(
      '/circles?membership=discoverable&page=2&per_page=20',
    );
  });

  test('parses a null distance', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circles: [createCircleSummary({ distance: null })],
        pagination: circlesPagination,
      }),
    );

    const page = await fetchCircles(fetchImpl, {
      membership: 'mine',
      page: 1,
    });

    expect(page.circles[0].distance).toBeNull();
  });

  test('treats an absent distance the same as null', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const summary = createCircleSummary();

    delete (summary as Record<string, unknown>).distance;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circles: [summary],
        pagination: circlesPagination,
      }),
    );

    const page = await fetchCircles(fetchImpl, {
      membership: 'mine',
      page: 1,
    });

    expect(page.circles[0].distance).toBeNull();
  });

  test('maps an unknown circle_type to null', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circles: [createCircleSummary({ circle_type: 'members_only' })],
        pagination: circlesPagination,
      }),
    );

    const page = await fetchCircles(fetchImpl, {
      membership: 'mine',
      page: 1,
    });

    expect(page.circles[0].circle_type).toBeNull();
  });

  test('normalizes a relative image url to null', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circles: [
          createCircleSummary({ image_url: '/static/img/circle-default.png' }),
        ],
        pagination: circlesPagination,
      }),
    );

    const page = await fetchCircles(fetchImpl, {
      membership: 'mine',
      page: 1,
    });

    expect(page.circles[0].image_url).toBeNull();
  });

  test('forwards the abort signal', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const controller = new AbortController();

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ circles: [], pagination: circlesPagination }),
    );

    await fetchCircles(fetchImpl, {
      membership: 'mine',
      page: 1,
      signal: controller.signal,
    });

    expect(fetchImpl).toHaveBeenCalledWith('/circles?membership=mine&page=1', {
      signal: controller.signal,
    });
  });

  test('sends radius after per_page for discoverable circles', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValue(
      createMockResponse({ circles: [], pagination: circlesPagination }),
    );

    await fetchCircles(fetchImpl, {
      membership: 'discoverable',
      page: 1,
      radius: 10,
    });
    expect(getRequestPath(fetchImpl)).toBe(
      '/circles?membership=discoverable&page=1&radius=10',
    );

    await fetchCircles(fetchImpl, {
      membership: 'discoverable',
      q: 'oak',
      page: 1,
      perPage: 20,
      radius: 10,
    });
    expect(fetchImpl).toHaveBeenLastCalledWith(
      '/circles?membership=discoverable&page=1&q=oak&per_page=20&radius=10',
      { signal: undefined },
    );
  });

  test('drops radius for the mine list', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ circles: [], pagination: circlesPagination }),
    );

    await fetchCircles(fetchImpl, { membership: 'mine', page: 1, radius: 10 });

    expect(getRequestPath(fetchImpl)).toBe('/circles?membership=mine&page=1');
  });

  test('sends no radius when none is given', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ circles: [], pagination: circlesPagination }),
    );

    await fetchCircles(fetchImpl, { membership: 'discoverable', page: 1 });

    expect(getRequestPath(fetchImpl)).toBe(
      '/circles?membership=discoverable&page=1',
    );
  });

  test('rejects a malformed circle', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circles: [createCircleSummary({ is_regional: 'yes' })],
        pagination: circlesPagination,
      }),
    );

    await expect(
      fetchCircles(fetchImpl, { membership: 'mine', page: 1 }),
    ).rejects.toThrow('Invalid circle payload.');
  });

  test('propagates a 404 as an ApiError', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        {
          error: {
            code: 'NOT_FOUND',
            message: 'Resource not found.',
            details: {},
          },
        },
        404,
      ),
    );

    const error = await fetchCircles(fetchImpl, {
      membership: 'mine',
      page: 1,
    }).catch((caught: unknown) => caught);

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.code).toBe('NOT_FOUND');
    expect(isApiError(error) && error.status).toBe(404);
  });
});

describe('fetchCircleDetail', () => {
  test('requests a later members page by query string', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circle: createCircleSummary({
          can_view_members: true,
          is_last_member: false,
          pending_join_request: null,
          members: [],
          members_total: 25,
          members_page: 2,
          members_pages: 2,
        }),
      }),
    );

    await fetchCircleDetail(fetchImpl, CIRCLE_ID, { membersPage: 2 });

    expect(getRequestPath(fetchImpl)).toBe(
      `/circles/${CIRCLE_ID}?members_page=2`,
    );
  });

  test('parses a detail payload with members', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circle: createCircleSummary({
          is_member: true,
          can_view_members: true,
          is_last_member: false,
          pending_join_request: null,
          members: [
            {
              user: member,
              joined_at: '2026-02-01T09:00:00+00:00',
              is_admin: true,
            },
          ],
          members_total: 1,
          members_page: 1,
          members_pages: 1,
        }),
      }),
    );

    const { circle } = await fetchCircleDetail(fetchImpl, CIRCLE_ID);

    expect(getRequestPath(fetchImpl)).toBe(`/circles/${CIRCLE_ID}`);
    expect(circle.can_view_members).toBe(true);
    expect(circle.members).toEqual([
      { user: member, joined_at: '2026-02-01T09:00:00+00:00', is_admin: true },
    ]);
    expect(circle.members_total).toBe(1);
    expect(circle.pending_join_request).toBeNull();
  });

  test('parses hidden members as an empty list', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circle: createCircleSummary({
          circle_type: 'closed',
          can_view_members: false,
          is_last_member: false,
          pending_join_request: null,
          members: [],
          members_total: 0,
          members_page: 1,
          members_pages: 0,
        }),
      }),
    );

    const { circle } = await fetchCircleDetail(fetchImpl, CIRCLE_ID);

    expect(circle.can_view_members).toBe(false);
    expect(circle.members).toEqual([]);
  });

  test('parses a present pending_join_request', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circle: createCircleSummary({
          circle_type: 'closed',
          has_pending_join_request: true,
          can_view_members: false,
          is_last_member: false,
          pending_join_request: {
            id: 'd3333333-3333-4333-8333-333333333333',
            message: 'Would love to join.',
            status: 'pending',
            created_at: '2026-02-02T09:00:00+00:00',
          },
          members: [],
          members_total: 0,
          members_page: 1,
          members_pages: 0,
        }),
      }),
    );

    const { circle } = await fetchCircleDetail(fetchImpl, CIRCLE_ID);

    expect(circle.pending_join_request).toEqual({
      id: 'd3333333-3333-4333-8333-333333333333',
      message: 'Would love to join.',
      status: 'pending',
      created_at: '2026-02-02T09:00:00+00:00',
    });
  });

  test('treats an absent pending_join_request as null', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const circle = createCircleSummary({
      can_view_members: true,
      is_last_member: false,
      members: [],
      members_total: 0,
      members_page: 1,
      members_pages: 0,
    });

    fetchImpl.mockResolvedValueOnce(createMockResponse({ circle }));

    const { circle: parsed } = await fetchCircleDetail(fetchImpl, CIRCLE_ID);

    expect(parsed.pending_join_request).toBeNull();
  });

  test('accepts a circle whose member list is hidden', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circle: createCircleSummary({
          can_view_members: false,
          is_last_member: false,
          pending_join_request: null,
          members: [],
          members_total: null,
          members_page: null,
          members_pages: null,
        }),
      }),
    );

    const { circle } = await fetchCircleDetail(fetchImpl, CIRCLE_ID);

    expect(circle).toMatchObject({
      can_view_members: false,
      members: [],
      members_total: 0,
      members_page: 1,
      members_pages: 0,
    });
  });

  test('rejects a malformed detail payload', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        circle: createCircleSummary({
          can_view_members: true,
          is_last_member: false,
          members: [{ user: member, joined_at: '2026-02-01T09:00:00+00:00' }],
          members_total: 1,
          members_page: 1,
          members_pages: 1,
        }),
      }),
    );

    await expect(fetchCircleDetail(fetchImpl, CIRCLE_ID)).rejects.toThrow(
      'Invalid circle detail payload.',
    );
  });

  test('propagates a 404 as an ApiError', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        {
          error: {
            code: 'NOT_FOUND',
            message: 'Resource not found.',
            details: {},
          },
        },
        404,
      ),
    );

    const error = await fetchCircleDetail(fetchImpl, CIRCLE_ID).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.code).toBe('NOT_FOUND');
    expect(isApiError(error) && error.status).toBe(404);
  });
});

describe('joinCircle', () => {
  test('sends a POST with a JSON message when given', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        membership_status: 'pending',
        join_request: {
          id: 'd3333333-3333-4333-8333-333333333333',
          message: 'Would love to join.',
          status: 'pending',
          created_at: '2026-02-02T09:00:00+00:00',
        },
      }),
    );

    const result = await joinCircle(fetchImpl, CIRCLE_ID, {
      message: 'Would love to join.',
    });

    expect(getRequestPath(fetchImpl)).toBe(`/circles/${CIRCLE_ID}/join`);
    const init = getRequestInit(fetchImpl);

    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      message: 'Would love to join.',
    });
    expect(result).toEqual({
      membership_status: 'pending',
      join_request: {
        id: 'd3333333-3333-4333-8333-333333333333',
        message: 'Would love to join.',
        status: 'pending',
        created_at: '2026-02-02T09:00:00+00:00',
      },
    });
  });

  test('sends an empty body when no message is given', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ membership_status: 'member', join_request: null }),
    );

    const result = await joinCircle(fetchImpl, CIRCLE_ID);

    const init = getRequestInit(fetchImpl);

    expect(JSON.parse(init?.body as string)).toEqual({});
    expect(result).toEqual({ membership_status: 'member', join_request: null });
  });

  test('rejects an unrecognized membership_status', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ membership_status: 'joined', join_request: null }),
    );

    await expect(joinCircle(fetchImpl, CIRCLE_ID)).rejects.toThrow(
      'Invalid join circle payload.',
    );
  });

  test('propagates a 400 already-joined error as an ApiError', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        {
          error: {
            code: 'INVALID_ACTION',
            message: 'You are already a member of this circle.',
            details: {},
          },
        },
        400,
      ),
    );

    const error = await joinCircle(fetchImpl, CIRCLE_ID).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.code).toBe('INVALID_ACTION');
    expect(isApiError(error) && error.status).toBe(400);
  });
});

describe('cancelJoinRequest', () => {
  test('sends a POST with no body and parses the response', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({ canceled: true }));

    const result = await cancelJoinRequest(fetchImpl, CIRCLE_ID);

    expect(getRequestPath(fetchImpl)).toBe(
      `/circles/${CIRCLE_ID}/cancel-request`,
    );
    const init = getRequestInit(fetchImpl);

    expect(init).toEqual({ method: 'POST' });
    expect(result).toEqual({ canceled: true });
  });

  test('parses canceled: false when there was no pending request', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({ canceled: false }));

    const result = await cancelJoinRequest(fetchImpl, CIRCLE_ID);

    expect(result).toEqual({ canceled: false });
  });

  test('rejects a malformed response', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(createMockResponse({}));

    await expect(cancelJoinRequest(fetchImpl, CIRCLE_ID)).rejects.toThrow(
      'Invalid cancel join request payload.',
    );
  });

  test('propagates an ApiError', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        {
          error: {
            code: 'FORBIDDEN',
            message: 'You are not allowed to do this.',
            details: {},
          },
        },
        403,
      ),
    );

    const error = await cancelJoinRequest(fetchImpl, CIRCLE_ID).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error)).toBe(true);
    expect(isApiError(error) && error.code).toBe('FORBIDDEN');
    expect(isApiError(error) && error.status).toBe(403);
  });
});

describe('fetchAllMyCircles', () => {
  const OTHER_ID = 'c2222222-2222-4222-8222-222222222222';

  function pageOf(
    circles: ReturnType<typeof createCircleSummary>[],
    page: number,
    hasNext: boolean,
  ) {
    return createMockResponse({
      circles,
      pagination: {
        page,
        per_page: 50,
        total: 2,
        pages: hasNext ? 2 : 1,
        has_next: hasNext,
        has_prev: page > 1,
      },
    });
  }

  test('makes one request when the first page has no next', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(pageOf([createCircleSummary()], 1, false));

    const circles = await fetchAllMyCircles(fetchImpl);

    expect(circles.map((circle) => circle.id)).toEqual([CIRCLE_ID]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(getRequestPath(fetchImpl)).toBe(
      '/circles?membership=mine&page=1&per_page=50',
    );
  });

  test('follows has_next across pages and stops when it is false', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl
      .mockResolvedValueOnce(pageOf([createCircleSummary()], 1, true))
      .mockResolvedValueOnce(
        pageOf([createCircleSummary({ id: OTHER_ID, name: 'Zed' })], 2, false),
      );

    const circles = await fetchAllMyCircles(fetchImpl);

    expect(circles).toHaveLength(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls.map((call) => call[0])).toEqual([
      '/circles?membership=mine&page=1&per_page=50',
      '/circles?membership=mine&page=2&per_page=50',
    ]);
  });

  test('de-duplicates a circle repeated across pages', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl
      .mockResolvedValueOnce(pageOf([createCircleSummary()], 1, true))
      .mockResolvedValueOnce(
        pageOf(
          [
            createCircleSummary(),
            createCircleSummary({ id: OTHER_ID, name: 'Zed' }),
          ],
          2,
          false,
        ),
      );

    const circles = await fetchAllMyCircles(fetchImpl);

    expect(circles.map((circle) => circle.id)).toEqual([CIRCLE_ID, OTHER_ID]);
  });

  test('sorts circles by name', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      pageOf(
        [
          createCircleSummary({ id: OTHER_ID, name: 'Zed' }),
          createCircleSummary({ name: 'Alpha' }),
        ],
        1,
        false,
      ),
    );

    const circles = await fetchAllMyCircles(fetchImpl);

    expect(circles.map((circle) => circle.name)).toEqual(['Alpha', 'Zed']);
  });

  test('forwards the abort signal on every request', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const controller = new AbortController();

    fetchImpl
      .mockResolvedValueOnce(pageOf([createCircleSummary()], 1, true))
      .mockResolvedValueOnce(pageOf([], 2, false));

    await fetchAllMyCircles(fetchImpl, { signal: controller.signal });

    expect(fetchImpl.mock.calls.map((call) => call[1])).toEqual([
      { signal: controller.signal },
      { signal: controller.signal },
    ]);
  });
});

describe('has_location', () => {
  function detailWith(overrides: Record<string, unknown>) {
    return createMockResponse({
      circle: createCircleSummary({
        can_view_members: true,
        is_last_member: false,
        pending_join_request: null,
        members: [],
        members_total: 0,
        members_page: 1,
        members_pages: 0,
        ...overrides,
      }),
    });
  }

  test.each([
    [true, true],
    [false, false],
  ])('parses has_location %p', async (value, expected) => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(detailWith({ has_location: value }));

    const { circle } = await fetchCircleDetail(fetchImpl, CIRCLE_ID);

    expect(circle.has_location).toBe(expected);
  });

  test('treats a missing has_location as null', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(detailWith({}));

    const { circle } = await fetchCircleDetail(fetchImpl, CIRCLE_ID);

    expect(circle.has_location).toBeNull();
  });
});

describe('fetchCircleJoinRequests', () => {
  const joinRequest = {
    id: 'd3333333-3333-4333-8333-333333333333',
    message: 'I live on Oak Street.',
    status: 'pending',
    created_at: '2026-02-02T09:00:00+00:00',
    user: member,
  };

  function joinRequestPage(page: number, overrides?: Record<string, unknown>) {
    return createMockResponse({
      join_requests: [joinRequest],
      pagination: { ...circlesPagination, page, pages: 2, ...overrides },
    });
  }

  test('requests the first page without a query string', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;
    const controller = new AbortController();

    fetchImpl.mockResolvedValueOnce(joinRequestPage(1));

    const result = await fetchCircleJoinRequests(fetchImpl, CIRCLE_ID, {
      page: 1,
      signal: controller.signal,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      `/circles/${CIRCLE_ID}/join-requests`,
      { signal: controller.signal },
    );
    expect(result.join_requests).toEqual([joinRequest]);
    expect(result.pagination.page).toBe(1);
  });

  test('requests later pages by query string', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(joinRequestPage(2));

    await fetchCircleJoinRequests(fetchImpl, CIRCLE_ID, { page: 2 });

    expect(getRequestPath(fetchImpl)).toBe(
      `/circles/${CIRCLE_ID}/join-requests?page=2`,
    );
  });

  test('parses a null message', () => {
    expect(
      parseCircleJoinRequestPage({
        join_requests: [{ ...joinRequest, message: null }],
        pagination: circlesPagination,
      }).join_requests[0].message,
    ).toBeNull();
  });

  test('rejects a request without a user', () => {
    expect(() =>
      parseCircleJoinRequestPage({
        join_requests: [{ ...joinRequest, user: undefined }],
        pagination: circlesPagination,
      }),
    ).toThrow();
  });

  test('rejects a payload without join_requests', () => {
    expect(() =>
      parseCircleJoinRequestPage({ pagination: circlesPagination }),
    ).toThrow('Invalid join requests payload.');
  });

  test('propagates a 403 as an ApiError', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        { error: { code: 'FORBIDDEN', message: 'Admins only.' } },
        403,
      ),
    );

    const error: unknown = await fetchCircleJoinRequests(fetchImpl, CIRCLE_ID, {
      page: 1,
    }).catch((caught: unknown) => caught);

    expect(isApiError(error) && error.status).toBe(403);
  });
});

describe('fetchCircleRecommendations', () => {
  function createRecommendation(overrides?: Record<string, unknown>) {
    return {
      circle: createCircleSummary({ is_regional: true }),
      join_label: 'Join circle',
      activity_text: '3 items shared this week',
      ...overrides,
    };
  }

  test('requests the default limit and parses a full entry', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ recommendations: [createRecommendation()] }),
    );

    const result = await fetchCircleRecommendations(fetchImpl);

    expect(getRequestPath(fetchImpl)).toBe('/circles/recommendations?limit=4');
    expect(result).toEqual([
      {
        circle: expect.objectContaining({
          id: CIRCLE_ID,
          name: 'Oak Street Tools',
          circle_type: 'open',
          is_regional: true,
          distance: '1-2 mi',
        }),
        join_label: 'Join circle',
        activity_text: '3 items shared this week',
      },
    ]);
    // Reuses the summary parser, so unknown fields are dropped.
    expect(result[0].circle).not.toHaveProperty('distance_miles');
  });

  test('sends the requested limit and passes the abort signal', async () => {
    const controller = new AbortController();
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({ recommendations: [] }),
    );

    await expect(
      fetchCircleRecommendations(fetchImpl, 2, { signal: controller.signal }),
    ).resolves.toEqual([]);

    expect(getRequestPath(fetchImpl)).toBe('/circles/recommendations?limit=2');
    expect(getRequestInit(fetchImpl)).toEqual({ signal: controller.signal });
  });

  test('keeps the server order', async () => {
    const OTHER_ID = 'e5555555-5555-4555-8555-555555555555';
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse({
        recommendations: [
          createRecommendation(),
          createRecommendation({
            circle: createCircleSummary({
              id: OTHER_ID,
              name: 'Aardvark Lane',
              circle_type: 'closed',
            }),
            join_label: 'Request to join',
          }),
        ],
      }),
    );

    const result = await fetchCircleRecommendations(fetchImpl);

    expect(result.map((entry) => entry.circle.id)).toEqual([
      CIRCLE_ID,
      OTHER_ID,
    ]);
    expect(result[1].join_label).toBe('Request to join');
  });

  test('surfaces an API error', async () => {
    const fetchImpl = jest.fn() as jest.MockedFunction<ApiFetch>;

    fetchImpl.mockResolvedValueOnce(
      createMockResponse(
        { error: { code: 'RATE_LIMITED', message: 'Slow down.' } },
        429,
      ),
    );

    const error = await fetchCircleRecommendations(fetchImpl).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error)).toBe(true);
  });
});

describe('normalizeRecommendationLimit', () => {
  test.each([
    [undefined, 4],
    [1, 1],
    [3, 3],
    [4, 4],
    [0, 1],
    [-2, 1],
    [9, 4],
    [2.7, 2],
    [Number.NaN, 4],
  ])('maps %p to %p', (input, expected) => {
    expect(normalizeRecommendationLimit(input)).toBe(expected);
  });
});

describe('parseCircleRecommendationsResponse', () => {
  const entry = {
    circle: createCircleSummary(),
    join_label: 'Join circle',
    activity_text: null,
  };

  test('keeps a null activity_text', () => {
    expect(
      parseCircleRecommendationsResponse({ recommendations: [entry] })
        .recommendations[0].activity_text,
    ).toBeNull();
  });

  test('treats a missing activity_text as null', () => {
    const { activity_text: _omitted, ...withoutActivity } = entry;

    expect(
      parseCircleRecommendationsResponse({
        recommendations: [withoutActivity],
      }).recommendations[0].activity_text,
    ).toBeNull();
  });

  test('accepts an empty list', () => {
    expect(parseCircleRecommendationsResponse({ recommendations: [] })).toEqual(
      { recommendations: [] },
    );
  });

  test.each<[string, unknown]>([
    ['a non-object payload', null],
    ['a missing recommendations key', {}],
    ['a non-array recommendations value', { recommendations: {} }],
    ['a non-object entry', { recommendations: ['nope'] }],
    [
      'a missing circle',
      { recommendations: [{ ...entry, circle: undefined }] },
    ],
    [
      'a malformed circle',
      {
        recommendations: [
          { ...entry, circle: createCircleSummary({ id: 42 }) },
        ],
      },
    ],
    [
      'a missing join_label',
      { recommendations: [{ ...entry, join_label: undefined }] },
    ],
    [
      'a non-string activity_text',
      { recommendations: [{ ...entry, activity_text: 3 }] },
    ],
  ])('rejects %s', (_label, payload) => {
    expect(() => parseCircleRecommendationsResponse(payload)).toThrow();
  });

  test('rejects the whole list when one entry is malformed', () => {
    expect(() =>
      parseCircleRecommendationsResponse({
        recommendations: [entry, { ...entry, join_label: null }],
      }),
    ).toThrow('Invalid circle recommendations payload.');
  });
});
