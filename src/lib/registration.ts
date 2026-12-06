import {
  buildJsonRequestInit,
  isApiError,
  readJsonOrThrow,
  UnreadableResponseError,
  type ApiFetch,
} from './api';
import {
  LOCATION_REQUEST_TIMEOUT_MS,
  type AddressInput,
  type Coordinates,
} from './location';
import { isNullableString, isObject, isString, matchEnum } from './parse';
import type { DigestFrequency } from './profile';
import type { AuthenticatedUser } from './session';

// Mirrors the backend's RegisterRequestSchema limits.
export const NAME_MAX_LENGTH = 50;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 100;

export const REGISTRATION_LOCATION_METHODS = [
  'address',
  'coordinates',
  'skip',
] as const;

export type RegistrationLocationMethod =
  (typeof REGISTRATION_LOCATION_METHODS)[number];

/** Location part of the sign-up body, keyed on `location_method`. */
export type RegistrationLocation =
  | { location_method: 'skip' }
  | ({ location_method: 'coordinates' } & Coordinates)
  | ({ location_method: 'address' } & AddressInput);

export type RegisterPayload = {
  email: string;
  first_name: string;
  last_name: string;
  password: string;
  /** The backend rejects a sign-up without an explicit `true`. */
  age_confirm: true;
  /** Omitted means the backend default (weekly). */
  digest_frequency?: DigestFrequency;
} & RegistrationLocation;

export type RegistrationResult = {
  user: AuthenticatedUser;
  email_confirmation_sent: boolean;
  location_method: RegistrationLocationMethod;
  geocoding_failed: boolean;
};

export type RegistrationEmailStatus = 'confirmed' | 'unconfirmed';

const EMAIL_STATUSES: readonly RegistrationEmailStatus[] = [
  'confirmed',
  'unconfirmed',
];

/**
 * The exact JSON body for `POST /auth/register`. The backend rejects unknown
 * fields, so only the keys for the chosen location method are included.
 */
export function buildRegisterBody(
  payload: RegisterPayload,
): Record<string, string | number | boolean> {
  const body: Record<string, string | number | boolean> = {
    email: payload.email.trim(),
    first_name: payload.first_name.trim(),
    last_name: payload.last_name.trim(),
    password: payload.password,
    age_confirm: payload.age_confirm,
    location_method: payload.location_method,
  };

  if (payload.digest_frequency !== undefined) {
    body.digest_frequency = payload.digest_frequency;
  }

  if (payload.location_method === 'coordinates') {
    body.latitude = payload.latitude;
    body.longitude = payload.longitude;
  } else if (payload.location_method === 'address') {
    body.street = payload.street.trim();
    body.city = payload.city.trim();
    body.state = payload.state.trim();
    body.zip_code = payload.zip_code.trim();
    body.country = payload.country.trim();
  }

  return body;
}

function parseRegisteredUser(value: unknown): AuthenticatedUser {
  if (
    !isObject(value) ||
    !isString(value.id) ||
    !isString(value.email) ||
    typeof value.email_confirmed !== 'boolean' ||
    !isString(value.first_name) ||
    !isString(value.last_name) ||
    !isString(value.full_name) ||
    !isNullableString(value.profile_image_url)
  ) {
    throw new Error('Invalid registered user payload.');
  }

  return {
    id: value.id,
    email: value.email,
    email_confirmed: value.email_confirmed,
    first_name: value.first_name,
    last_name: value.last_name,
    full_name: value.full_name,
    profile_image_url: value.profile_image_url ?? null,
  };
}

/** Parses the 201 body. No tokens come back: the member signs in after confirming. */
export function parseRegistrationResult(value: unknown): RegistrationResult {
  if (!isObject(value)) {
    throw new Error('Invalid registration payload.');
  }

  const locationMethod = matchEnum(
    isString(value.location_method) ? value.location_method : null,
    REGISTRATION_LOCATION_METHODS,
  );

  if (
    !locationMethod ||
    typeof value.email_confirmation_sent !== 'boolean' ||
    typeof value.geocoding_failed !== 'boolean'
  ) {
    throw new Error('Invalid registration payload.');
  }

  return {
    user: parseRegisteredUser(value.user),
    email_confirmation_sent: value.email_confirmation_sent,
    location_method: locationMethod,
    geocoding_failed: value.geocoding_failed,
  };
}

export async function register(
  fetchImpl: ApiFetch,
  payload: RegisterPayload,
): Promise<RegistrationResult> {
  // Address geocoding is synchronous on the backend.
  const timeoutMs =
    payload.location_method === 'address'
      ? LOCATION_REQUEST_TIMEOUT_MS
      : undefined;
  const response = await fetchImpl(
    '/auth/register',
    buildJsonRequestInit(buildRegisterBody(payload), {
      method: 'POST',
      timeoutMs,
    }),
  );
  const body = await readJsonOrThrow<unknown>(response);

  // The account exists now; a reply the app can't read must not invite a retry.
  try {
    return parseRegistrationResult(body);
  } catch (error) {
    throw new UnreadableResponseError(error);
  }
}

/**
 * For a 409 `CONFLICT` on sign-up: whether the existing account for that
 * email is confirmed. Anything else (other errors, missing or unknown
 * status) is `null`.
 */
export function readRegistrationEmailStatus(
  error: unknown,
): RegistrationEmailStatus | null {
  if (!isApiError(error) || error.code !== 'CONFLICT') {
    return null;
  }

  const status = error.details?.email_status;

  return matchEnum(isString(status) ? status : null, EMAIL_STATUSES);
}
