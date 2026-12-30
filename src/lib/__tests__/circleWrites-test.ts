import { File } from 'expo-file-system';

import {
  isApiError,
  UnreadableResponseError,
  UPLOAD_REQUEST_TIMEOUT_MS,
  type ApiFetch,
  type ApiRequestInit,
} from '../api';
import {
  createCircle,
  decideJoinRequest,
  leaveCircle,
  performMemberAction,
  updateCircle,
  type CircleWriteInput,
} from '../circleWrites';
import { LOCATION_REQUEST_TIMEOUT_MS } from '../location';
import {
  getRequestBody,
  jsonResponse,
} from '../../test-utils/renderWithProviders';

const CIRCLE_ID = 'c1111111-1111-4111-8111-111111111111';
const USER_ID = 'a2222222-2222-4222-8222-222222222222';
const REQUEST_ID = 'd3333333-3333-4333-8333-333333333333';

const circlePayload = {
  id: CIRCLE_ID,
  name: 'Oak Street Tools',
  description: 'Neighborhood tool share.',
  circle_type: 'open',
  is_regional: false,
  regional_radius_miles: null,
  created_at: '2026-01-10T12:00:00+00:00',
  image_url: null,
  requires_join_approval: false,
  member_count: 1,
  is_member: true,
  is_admin: true,
  has_pending_join_request: false,
  pending_join_request_count: 0,
  has_location: true,
  can_view_members: true,
  is_last_member: true,
  pending_join_request: null,
  members: [],
  members_total: 1,
  members_page: 1,
  members_pages: 1,
};

function baseInput(overrides?: Partial<CircleWriteInput>): CircleWriteInput {
  return {
    name: '  Oak Street Tools ',
    description: ' Neighborhood tool share. ',
    circle_type: 'open',
    location: { method: 'skip' },
    photo: null,
    ...overrides,
  };
}

function okFetch(
  body: unknown = { circle: circlePayload, geocoding_failed: false },
) {
  return jest.fn<ReturnType<ApiFetch>, Parameters<ApiFetch>>(async () =>
    jsonResponse(body),
  ) as jest.MockedFunction<ApiFetch>;
}

function lastCall(fetchImpl: jest.MockedFunction<ApiFetch>) {
  const [path, init] = fetchImpl.mock.calls[0];

  return { path, init: init as ApiRequestInit };
}

async function appendedParts(
  run: () => Promise<unknown>,
): Promise<unknown[][]> {
  const spy = jest.spyOn(FormData.prototype, 'append');

  try {
    await run();

    return spy.mock.calls.map((call) => [...call]);
  } finally {
    spy.mockRestore();
  }
}

describe('createCircle', () => {
  test('POSTs trimmed JSON fields with location_method skip', async () => {
    const fetchImpl = okFetch();

    const result = await createCircle(fetchImpl, baseInput());
    const { path, init } = lastCall(fetchImpl);

    expect(path).toBe('/circles');
    expect(init.method).toBe('POST');
    expect(init.timeoutMs).toBeUndefined();
    expect(getRequestBody(init)).toEqual({
      name: 'Oak Street Tools',
      description: 'Neighborhood tool share.',
      circle_type: 'open',
      location_method: 'skip',
    });
    expect(result.circle.id).toBe(CIRCLE_ID);
    expect(result.geocoding_failed).toBe(false);
  });

  test('sends coordinates', async () => {
    const fetchImpl = okFetch();

    await createCircle(
      fetchImpl,
      baseInput({
        location: { method: 'coordinates', latitude: 40.5, longitude: -74.25 },
      }),
    );

    expect(getRequestBody(lastCall(fetchImpl).init)).toMatchObject({
      location_method: 'coordinates',
      latitude: 40.5,
      longitude: -74.25,
    });
    expect(lastCall(fetchImpl).init.timeoutMs).toBeUndefined();
  });

  test('sends trimmed address fields with the location timeout', async () => {
    const fetchImpl = okFetch({
      circle: circlePayload,
      geocoding_failed: true,
    });

    const result = await createCircle(
      fetchImpl,
      baseInput({
        location: {
          method: 'address',
          street: ' 1 Oak St ',
          city: ' Springfield ',
          state: ' IL ',
          zip_code: ' 62701 ',
          country: ' USA ',
        },
      }),
    );
    const { init } = lastCall(fetchImpl);

    expect(getRequestBody(init)).toEqual({
      name: 'Oak Street Tools',
      description: 'Neighborhood tool share.',
      circle_type: 'open',
      location_method: 'address',
      street: '1 Oak St',
      city: 'Springfield',
      state: 'IL',
      zip_code: '62701',
      country: 'USA',
    });
    expect(init.timeoutMs).toBe(LOCATION_REQUEST_TIMEOUT_MS);
    expect(result.geocoding_failed).toBe(true);
  });

  test('sends multipart with the image part and the upload timeout', async () => {
    const fetchImpl = okFetch();

    const parts = await appendedParts(() =>
      createCircle(
        fetchImpl,
        baseInput({
          circle_type: 'closed',
          location: { method: 'coordinates', latitude: 1.5, longitude: 2.5 },
          photo: { kind: 'new', uri: 'file:///tmp/circle.jpg' },
        }),
      ),
    );
    const { init } = lastCall(fetchImpl);

    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.timeoutMs).toBe(UPLOAD_REQUEST_TIMEOUT_MS);
    expect(
      (init.headers as Record<string, string>)['Content-Type'],
    ).toBeUndefined();
    expect(parts).toEqual([
      ['name', 'Oak Street Tools'],
      ['description', 'Neighborhood tool share.'],
      ['circle_type', 'closed'],
      ['location_method', 'coordinates'],
      ['latitude', '1.5'],
      ['longitude', '2.5'],
      ['image', new File('file:///tmp/circle.jpg')],
    ]);
  });

  test('passes an ApiError through', async () => {
    const fetchImpl = jest.fn<ReturnType<ApiFetch>, Parameters<ApiFetch>>(
      async () =>
        jsonResponse(
          {
            error: {
              code: 'CONFLICT',
              message: 'A circle with this name already exists.',
            },
          },
          409,
        ),
    ) as jest.MockedFunction<ApiFetch>;

    const error: unknown = await createCircle(fetchImpl, baseInput()).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error) && error.status).toBe(409);
  });

  test('wraps an unreadable success body in UnreadableResponseError', async () => {
    await expect(
      createCircle(okFetch({ circle: { id: CIRCLE_ID } }), baseInput()),
    ).rejects.toBeInstanceOf(UnreadableResponseError);
    await expect(
      createCircle(okFetch(null), baseInput()),
    ).rejects.toBeInstanceOf(UnreadableResponseError);
  });
});

describe('updateCircle', () => {
  test('PATCHes the circle path with JSON', async () => {
    const fetchImpl = okFetch();

    await updateCircle(fetchImpl, CIRCLE_ID, baseInput());
    const { path, init } = lastCall(fetchImpl);

    expect(path).toBe(`/circles/${CIRCLE_ID}`);
    expect(init.method).toBe('PATCH');
    expect(getRequestBody(init)).not.toHaveProperty('delete_image');
  });

  test('sends delete_image when the photo is removed', async () => {
    const fetchImpl = okFetch();

    await updateCircle(
      fetchImpl,
      CIRCLE_ID,
      baseInput({ photo: { kind: 'remove' } }),
    );

    expect(getRequestBody(lastCall(fetchImpl).init)).toEqual({
      name: 'Oak Street Tools',
      description: 'Neighborhood tool share.',
      circle_type: 'open',
      location_method: 'skip',
      delete_image: true,
    });
  });

  test('uses multipart for a new photo', async () => {
    const fetchImpl = okFetch();

    await updateCircle(
      fetchImpl,
      CIRCLE_ID,
      baseInput({ photo: { kind: 'new', uri: 'file:///tmp/circle.jpg' } }),
    );
    const { init } = lastCall(fetchImpl);

    expect(init.method).toBe('PATCH');
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.timeoutMs).toBe(UPLOAD_REQUEST_TIMEOUT_MS);
  });

  test('wraps an unreadable success body in UnreadableResponseError', async () => {
    await expect(
      updateCircle(okFetch({}), CIRCLE_ID, baseInput()),
    ).rejects.toBeInstanceOf(UnreadableResponseError);
  });
});

describe('leaveCircle', () => {
  test('POSTs to the leave path', async () => {
    const fetchImpl = okFetch({ circle_deleted: true });

    await expect(leaveCircle(fetchImpl, CIRCLE_ID)).resolves.toEqual({
      circle_deleted: true,
    });
    expect(fetchImpl).toHaveBeenCalledWith(`/circles/${CIRCLE_ID}/leave`, {
      method: 'POST',
    });
  });

  test('wraps an unreadable success body in UnreadableResponseError', async () => {
    await expect(leaveCircle(okFetch({}), CIRCLE_ID)).rejects.toBeInstanceOf(
      UnreadableResponseError,
    );
  });

  test('passes an ApiError through', async () => {
    const fetchImpl = jest.fn<ReturnType<ApiFetch>, Parameters<ApiFetch>>(
      async () =>
        jsonResponse(
          { error: { code: 'INVALID_ACTION', message: 'Not a member.' } },
          400,
        ),
    ) as jest.MockedFunction<ApiFetch>;

    const error: unknown = await leaveCircle(fetchImpl, CIRCLE_ID).catch(
      (caught: unknown) => caught,
    );

    expect(isApiError(error) && error.code).toBe('INVALID_ACTION');
  });
});

describe('decideJoinRequest', () => {
  test.each(['approve', 'reject'] as const)(
    'POSTs the %s path',
    async (decision) => {
      const fetchImpl = okFetch({
        join_request: { id: REQUEST_ID, status: `${decision}d` },
      });

      await expect(
        decideJoinRequest(fetchImpl, CIRCLE_ID, REQUEST_ID, decision),
      ).resolves.toEqual({ status: `${decision}d` });
      expect(fetchImpl).toHaveBeenCalledWith(
        `/circles/${CIRCLE_ID}/join-requests/${REQUEST_ID}/${decision}`,
        { method: 'POST' },
      );
    },
  );

  test('sends a rejection message', async () => {
    const fetchImpl = okFetch({
      join_request: { id: REQUEST_ID, status: 'rejected' },
    });

    await decideJoinRequest(
      fetchImpl,
      CIRCLE_ID,
      REQUEST_ID,
      'reject',
      'Try the Elm Street circle.',
    );

    expect(getRequestBody(fetchImpl.mock.calls[0][1])).toEqual({
      message: 'Try the Elm Street circle.',
    });
  });

  test('wraps an unreadable success body in UnreadableResponseError', async () => {
    await expect(
      decideJoinRequest(
        okFetch({ join_request: {} }),
        CIRCLE_ID,
        REQUEST_ID,
        'approve',
      ),
    ).rejects.toBeInstanceOf(UnreadableResponseError);
  });
});

describe('performMemberAction', () => {
  test.each([
    ['remove', `/circles/${CIRCLE_ID}/members/${USER_ID}`, 'DELETE'],
    ['make-admin', `/circles/${CIRCLE_ID}/admins/${USER_ID}`, 'POST'],
    ['remove-admin', `/circles/${CIRCLE_ID}/admins/${USER_ID}`, 'DELETE'],
  ] as const)('%s sends the matching request', async (action, path, method) => {
    const fetchImpl = okFetch({ circle_id: CIRCLE_ID, user_id: USER_ID });

    await performMemberAction(fetchImpl, CIRCLE_ID, USER_ID, action);

    expect(fetchImpl).toHaveBeenCalledWith(path, { method });
  });

  test('passes an ApiError through', async () => {
    const fetchImpl = jest.fn<ReturnType<ApiFetch>, Parameters<ApiFetch>>(
      async () =>
        jsonResponse(
          { error: { code: 'FORBIDDEN', message: 'Admins only.' } },
          403,
        ),
    ) as jest.MockedFunction<ApiFetch>;

    const error: unknown = await performMemberAction(
      fetchImpl,
      CIRCLE_ID,
      USER_ID,
      'remove',
    ).catch((caught: unknown) => caught);

    expect(isApiError(error) && error.status).toBe(403);
  });
});
