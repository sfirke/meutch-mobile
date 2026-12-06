import {
  getRequestBody,
  jsonResponse,
  mockApiFetch,
} from '../../test-utils/renderWithProviders';
import {
  ApiError,
  DEFAULT_REQUEST_TIMEOUT_MS,
  UnreadableResponseError,
} from '../api';
import { readFieldError } from '../errorCopy';
import { LOCATION_REQUEST_TIMEOUT_MS } from '../location';
import {
  buildRegisterBody,
  readRegistrationEmailStatus,
  register,
  type RegisterPayload,
} from '../registration';

const ROUTE = 'POST /auth/register';

const BASE = {
  email: '  new.member@example.com ',
  first_name: ' Ada ',
  last_name: ' Lovelace ',
  password: ' correct horse ',
  age_confirm: true,
} as const;

const USER = {
  id: '6f1c1f0e-8d0a-4c6b-9a43-2b1f4f0c9a11',
  email: 'new.member@example.com',
  email_confirmed: false,
  first_name: 'Ada',
  last_name: 'Lovelace',
  full_name: 'Ada Lovelace',
  profile_image_url: null,
};

const CREATED = {
  user: USER,
  email_confirmation_sent: true,
  location_method: 'skip',
  geocoding_failed: false,
};

const EXPECTED_BASE_BODY = {
  email: 'new.member@example.com',
  first_name: 'Ada',
  last_name: 'Lovelace',
  password: ' correct horse ',
  age_confirm: true,
};

function errorEnvelope(
  code: string,
  message: string,
  status: number,
  details?: Record<string, unknown>,
) {
  return jsonResponse({ error: { code, message, details } }, status);
}

function created(body: unknown = CREATED) {
  return jsonResponse(body, 201);
}

describe('buildRegisterBody', () => {
  it('sends only the base fields for skip', () => {
    expect(buildRegisterBody({ ...BASE, location_method: 'skip' })).toEqual({
      ...EXPECTED_BASE_BODY,
      location_method: 'skip',
    });
  });

  it('sends only latitude and longitude for coordinates', () => {
    const body = buildRegisterBody({
      ...BASE,
      location_method: 'coordinates',
      latitude: 42.28,
      longitude: -83.74,
    });

    expect(body).toEqual({
      ...EXPECTED_BASE_BODY,
      location_method: 'coordinates',
      latitude: 42.28,
      longitude: -83.74,
    });
  });

  it('sends the trimmed address fields for address', () => {
    const body = buildRegisterBody({
      ...BASE,
      location_method: 'address',
      street: ' 1 Main St ',
      city: ' Springfield ',
      state: ' IL ',
      zip_code: ' 62701 ',
      country: ' USA ',
    });

    expect(Object.keys(body).sort()).toEqual(
      [
        ...Object.keys(EXPECTED_BASE_BODY),
        'location_method',
        'street',
        'city',
        'state',
        'zip_code',
        'country',
      ].sort(),
    );
    expect(body).toMatchObject({
      street: '1 Main St',
      city: 'Springfield',
      state: 'IL',
      zip_code: '62701',
      country: 'USA',
    });
  });

  it('includes digest_frequency only when chosen', () => {
    expect(
      buildRegisterBody({
        ...BASE,
        location_method: 'skip',
        digest_frequency: 'daily',
      }),
    ).toMatchObject({ digest_frequency: 'daily' });
    expect(
      buildRegisterBody({ ...BASE, location_method: 'skip' }),
    ).not.toHaveProperty('digest_frequency');
  });

  it('rejects invalid shapes at compile time', () => {
    const mixed: RegisterPayload = {
      ...BASE,
      location_method: 'coordinates',
      latitude: 1,
      longitude: 2,
      // @ts-expect-error address fields are not allowed with coordinates
      street: '1 Main St',
    };
    const unconfirmed: RegisterPayload = {
      ...BASE,
      // @ts-expect-error age_confirm must be true
      age_confirm: false,
      location_method: 'skip',
    };

    expect([mixed, unconfirmed]).toHaveLength(2);
  });
});

describe('register', () => {
  it('posts the body to /auth/register and parses the 201', async () => {
    const fetchImpl = mockApiFetch({ [ROUTE]: () => created() });

    await expect(
      register(fetchImpl, { ...BASE, location_method: 'skip' }),
    ).resolves.toEqual(CREATED);

    const [path, init] = fetchImpl.mock.calls[0];
    expect(`${init?.method} ${path}`).toBe(ROUTE);
    expect(getRequestBody(init)).toEqual({
      ...EXPECTED_BASE_BODY,
      location_method: 'skip',
    });
    expect(init?.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS).toBe(
      DEFAULT_REQUEST_TIMEOUT_MS,
    );
  });

  it('allows longer for address geocoding and reports a failed geocode', async () => {
    const fetchImpl = mockApiFetch({
      [ROUTE]: () =>
        created({
          ...CREATED,
          location_method: 'address',
          geocoding_failed: true,
        }),
    });

    const result = await register(fetchImpl, {
      ...BASE,
      location_method: 'address',
      street: '1 Main St',
      city: 'Springfield',
      state: 'IL',
      zip_code: '62701',
      country: 'USA',
    });

    expect(result).toMatchObject({
      location_method: 'address',
      geocoding_failed: true,
    });
    expect(fetchImpl.mock.calls[0][1]?.timeoutMs).toBe(
      LOCATION_REQUEST_TIMEOUT_MS,
    );
  });

  it('treats a missing profile image as null', async () => {
    const { profile_image_url: _omit, ...userWithoutImage } = USER;
    const fetchImpl = mockApiFetch({
      [ROUTE]: () => created({ ...CREATED, user: userWithoutImage }),
    });

    const result = await register(fetchImpl, {
      ...BASE,
      location_method: 'skip',
    });

    expect(result.user.profile_image_url).toBeNull();
  });

  it('throws UnreadableResponseError on a malformed 201', async () => {
    const bodies = [
      null,
      [],
      {},
      { ...CREATED, user: null },
      { ...CREATED, user: { ...USER, id: '' } },
      { ...CREATED, user: { ...USER, email_confirmed: 'no' } },
      { ...CREATED, email_confirmation_sent: 'yes' },
      { ...CREATED, location_method: 'map' },
      { ...CREATED, geocoding_failed: undefined },
    ];

    for (const body of bodies) {
      const fetchImpl = mockApiFetch({ [ROUTE]: () => created(body) });

      await expect(
        register(fetchImpl, { ...BASE, location_method: 'skip' }),
      ).rejects.toBeInstanceOf(UnreadableResponseError);
    }
  });

  it('passes a 422 through so field errors can be read', async () => {
    const fetchImpl = mockApiFetch({
      [ROUTE]: errorEnvelope('VALIDATION_ERROR', 'Validation failed.', 422, {
        first_name: ['Please enter your real name.'],
        password: ['Shorter than minimum length 8.'],
      }),
    });

    const error = await register(fetchImpl, {
      ...BASE,
      location_method: 'skip',
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect(readFieldError(error, 'first_name')).toBe(
      'Please enter your real name.',
    );
    expect(readFieldError(error, 'password')).toBe(
      'Shorter than minimum length 8.',
    );
    expect(readRegistrationEmailStatus(error)).toBeNull();
  });

  it.each(['confirmed', 'unconfirmed'] as const)(
    'reads email_status %s from a 409',
    async (emailStatus) => {
      const fetchImpl = mockApiFetch({
        [ROUTE]: errorEnvelope('CONFLICT', 'Email already registered.', 409, {
          email_status: emailStatus,
        }),
      });

      const error = await register(fetchImpl, {
        ...BASE,
        location_method: 'skip',
      }).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiError);
      expect(readRegistrationEmailStatus(error)).toBe(emailStatus);
    },
  );
});

describe('readRegistrationEmailStatus', () => {
  function conflict(details: Record<string, unknown> | null) {
    return new ApiError({
      code: 'CONFLICT',
      message: 'Email already registered.',
      status: 409,
      details,
    });
  }

  it.each([
    ['missing details', conflict(null)],
    ['missing status', conflict({})],
    ['unknown status', conflict({ email_status: 'pending' })],
    ['non-string status', conflict({ email_status: true })],
    ['empty status', conflict({ email_status: '' })],
    [
      'a different error code',
      new ApiError({
        code: 'BAD_REQUEST',
        message: 'Nope.',
        status: 400,
        details: { email_status: 'confirmed' },
      }),
    ],
    ['a non-API error', new Error('fetch failed')],
    ['a non-error', 'confirmed'],
  ])('returns null for %s', (_label, error) => {
    expect(readRegistrationEmailStatus(error)).toBeNull();
  });
});
